/** The application keyring: OVH applications (Application Key / Secret) kept in the browser, and their export. */
import { REGIONS, type RegionId } from "./regions";
import type { Application } from "./types";

/** One stored application. Unique by region and Application Key: an application exists in one region only. */
export interface KeyringEntry {
  applicationKey: string;
  applicationSecret: string;
  /** Free text chosen by the user, may be empty. */
  label: string;
  region: RegionId;
}

const EXPORT_FORMAT = "troussovh-apps";
const EXPORT_VERSION = 1;

function isFilledString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** Tell whether a value is a well-formed keyring entry. */
export function isKeyringEntry(value: unknown): value is KeyringEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    isFilledString(entry.applicationKey) &&
    isFilledString(entry.applicationSecret) &&
    typeof entry.label === "string" &&
    typeof entry.region === "string" &&
    Object.hasOwn(REGIONS, entry.region)
  );
}

function sameEntry(entry: KeyringEntry, region: RegionId, applicationKey: string): boolean {
  return entry.region === region && entry.applicationKey === applicationKey;
}

/** Add an entry, or replace the one with the same region and Application Key (keeping its place). */
export function upsertEntry(entries: readonly KeyringEntry[], entry: KeyringEntry): KeyringEntry[] {
  const exists = entries.some((item) => sameEntry(item, entry.region, entry.applicationKey));
  return exists
    ? entries.map((item) => (sameEntry(item, entry.region, entry.applicationKey) ? entry : item))
    : [...entries, entry];
}

/** Upsert an entry typed by the user: a blank label keeps the one already stored for that key. */
export function rememberEntry(entries: readonly KeyringEntry[], entry: KeyringEntry): KeyringEntry[] {
  const stored = entries.find((item) => sameEntry(item, entry.region, entry.applicationKey));
  return upsertEntry(
    entries,
    entry.label.trim() === "" && stored !== undefined ? { ...entry, label: stored.label } : entry,
  );
}

/** Keep the well-formed entries only, reduced to their fields, one per region and key (the last one wins). */
export function normalizeEntries(values: readonly unknown[]): KeyringEntry[] {
  return values
    .filter(isKeyringEntry)
    .reduce<KeyringEntry[]>(
      (entries, { applicationKey, applicationSecret, label, region }) =>
        upsertEntry(entries, { applicationKey, applicationSecret, label, region }),
      [],
    );
}

export function removeEntry(
  entries: readonly KeyringEntry[],
  region: RegionId,
  applicationKey: string,
): KeyringEntry[] {
  return entries.filter((item) => !sameEntry(item, region, applicationKey));
}

export function entriesForRegion(entries: readonly KeyringEntry[], region: RegionId): KeyringEntry[] {
  return entries.filter((item) => item.region === region);
}

/** How an entry is named in the UI: its label, else its Application Key. */
export function entryName(entry: KeyringEntry): string {
  return entry.label.trim() === "" ? entry.applicationKey : entry.label;
}

/** The export file's content (every region), stamped with `exportedAt` (ISO 8601, UTC). */
export function buildExport(entries: readonly KeyringEntry[], exportedAt: string): string {
  return `${JSON.stringify({ format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt, apps: entries }, null, 2)}\n`;
}

export type ImportError =
  | { kind: "unreadable" }
  | { kind: "notJson" }
  | { kind: "format" }
  | { kind: "version"; version: unknown }
  | { kind: "entry"; index: number };

/** Validate an export file entirely; any problem rejects the whole file. */
export function parseImport(text: string): { ok: true; entries: KeyringEntry[] } | { ok: false; error: ImportError } {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    return { ok: false, error: { kind: "notJson" } };
  }
  if (typeof document !== "object" || document === null || Array.isArray(document)) {
    return { ok: false, error: { kind: "format" } };
  }
  const { format, version, apps } = document as Record<string, unknown>;
  if (format !== EXPORT_FORMAT || version === undefined) {
    return { ok: false, error: { kind: "format" } };
  }
  if (version !== EXPORT_VERSION) {
    return { ok: false, error: { kind: "version", version } };
  }
  if (!Array.isArray(apps)) {
    return { ok: false, error: { kind: "format" } };
  }
  const invalid = apps.findIndex((app) => !isKeyringEntry(app));
  if (invalid !== -1) {
    return { ok: false, error: { kind: "entry", index: invalid } };
  }
  return { ok: true, entries: normalizeEntries(apps) };
}

/** Merge imported entries into the keyring: new ones are added, known ones take the imported secret and label. */
export function mergeImported(
  entries: readonly KeyringEntry[],
  imported: readonly KeyringEntry[],
): { entries: KeyringEntry[]; added: number; updated: number } {
  const key = (entry: KeyringEntry) => `${entry.region} ${entry.applicationKey}`;
  const known = new Set(entries.map(key));
  const touched = new Set(imported.map(key));
  const added = [...touched].filter((item) => !known.has(item)).length;
  return {
    entries: imported.reduce((merged, entry) => upsertEntry(merged, entry), [...entries]),
    added,
    updated: touched.size - added,
  };
}

/** One row of the Applications tab. */
export interface ApplicationView {
  applicationKey: string;
  /** Null when the application is only in the keyring (deleted at OVH, or another account's). */
  applicationId: number | null;
  title: string;
  /** OVH's status, null when unknown to OVH. */
  status: string | null;
  source: "both" | "ovh" | "keyring";
  /** The keyring entry, null when no secret is stored. */
  entry: KeyringEntry | null;
  isSessionApp: boolean;
}

/** Merge the account's applications with the region's keyring entries, by Application Key. */
export function applicationViews(
  ovhApps: readonly Application[],
  entries: readonly KeyringEntry[],
  region: RegionId,
  sessionApplicationKey: string,
): ApplicationView[] {
  const local = entriesForRegion(entries, region);
  const fromOvh = ovhApps.map((app): ApplicationView => {
    const entry = local.find((item) => item.applicationKey === app.applicationKey) ?? null;
    const fallback = entry === null ? app.applicationKey : entryName(entry);
    return {
      applicationKey: app.applicationKey,
      applicationId: app.applicationId,
      title: app.name.trim() === "" ? fallback : app.name,
      status: app.status,
      source: entry === null ? "ovh" : "both",
      entry,
      isSessionApp: app.applicationKey === sessionApplicationKey,
    };
  });
  const keyringOnly = local
    .filter((entry) => !ovhApps.some((app) => app.applicationKey === entry.applicationKey))
    .map((entry): ApplicationView => ({
      applicationKey: entry.applicationKey,
      applicationId: null,
      title: entryName(entry),
      status: null,
      source: "keyring",
      entry,
      isSessionApp: entry.applicationKey === sessionApplicationKey,
    }));
  return [...fromOvh, ...keyringOnly].toSorted(
    (x, y) => Number(y.isSessionApp) - Number(x.isSessionApp) || x.title.localeCompare(y.title),
  );
}
