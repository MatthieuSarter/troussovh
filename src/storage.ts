/** What TroussOVH keeps in the browser: AK/AS and region (local storage), the admin key (session storage only). */
import { isKeyringEntry, upsertEntry, type KeyringEntry } from "./core/keyring";
import { DEFAULT_REGION, REGIONS, type RegionId } from "./core/regions";

export interface StoredApp {
  applicationKey: string;
  applicationSecret: string;
}

const APP_KEY = "troussovh:app";
const REGION_KEY = "troussovh:region";
const ADMIN_KEY = "troussovh:admin-ck";
const KEYRING_KEY = "troussovh:apps";

type Area = "local" | "session";

/** Where to read or write: a storage object, or the browser's local/session storage by name. */
export type StorageTarget = Storage | Area;

/**
 * Run a storage access, or return `fallback` when the browser blocks storage (site data disabled): even reading
 * `globalThis.localStorage` throws then, so the browser storage is resolved inside the guard.
 */
function guarded<T>(target: StorageTarget | undefined, area: Area, access: (store: Storage) => T, fallback: T): T {
  try {
    const name = typeof target === "string" ? target : area;
    const store = typeof target === "object" ? target : undefined;
    return access(store ?? (name === "local" ? globalThis.localStorage : globalThis.sessionStorage));
  } catch {
    return fallback;
  }
}

export function loadApp(storage?: StorageTarget): StoredApp | null {
  return guarded(
    storage,
    "local",
    (store) => {
      const value: unknown = JSON.parse(store.getItem(APP_KEY) ?? "null");
      if (
        typeof value === "object" &&
        value !== null &&
        "applicationKey" in value &&
        "applicationSecret" in value &&
        typeof value.applicationKey === "string" &&
        typeof value.applicationSecret === "string"
      ) {
        return { applicationKey: value.applicationKey, applicationSecret: value.applicationSecret };
      }
      return null;
    },
    null,
  );
}

export function saveApp(app: StoredApp, storage?: StorageTarget): void {
  guarded(storage, "local", (store) => store.setItem(APP_KEY, JSON.stringify(app)), undefined);
}

export function clearApp(storage?: StorageTarget): void {
  guarded(storage, "local", (store) => store.removeItem(APP_KEY), undefined);
}

export function loadRegion(storage?: StorageTarget): RegionId {
  return guarded(
    storage,
    "local",
    (store) => {
      const value = store.getItem(REGION_KEY);
      return value !== null && Object.hasOwn(REGIONS, value) ? (value as RegionId) : DEFAULT_REGION;
    },
    DEFAULT_REGION,
  );
}

export function saveRegion(id: RegionId, storage?: StorageTarget): void {
  guarded(storage, "local", (store) => store.setItem(REGION_KEY, id), undefined);
}

/** The admin consumer key: session storage only, so it never outlives the browser tab. */
export function loadAdminKey(storage?: StorageTarget): string | null {
  return guarded(storage, "session", (store) => store.getItem(ADMIN_KEY), null);
}

export function saveAdminKey(consumerKey: string, storage?: StorageTarget): void {
  guarded(storage, "session", (store) => store.setItem(ADMIN_KEY, consumerKey), undefined);
}

export function clearAdminKey(storage?: StorageTarget): void {
  guarded(storage, "session", (store) => store.removeItem(ADMIN_KEY), undefined);
}

/** The application keyring (local storage). Unreadable content counts as empty; invalid entries are dropped. */
export function loadKeyring(storage?: StorageTarget): KeyringEntry[] {
  return guarded(
    storage,
    "local",
    (store) => {
      const value: unknown = JSON.parse(store.getItem(KEYRING_KEY) ?? "[]");
      return Array.isArray(value) ? value.filter(isKeyringEntry) : [];
    },
    [],
  );
}

export function saveKeyring(entries: readonly KeyringEntry[], storage?: StorageTarget): void {
  guarded(storage, "local", (store) => store.setItem(KEYRING_KEY, JSON.stringify(entries)), undefined);
}

/**
 * Move the single application remembered by earlier versions (local `troussovh:app`) into the keyring, in `region`,
 * then remove it. An entry already in the keyring for the same key wins. The tab's session-storage copy is untouched.
 */
export function migrateLegacyApp(region: RegionId, storage?: StorageTarget): void {
  const legacy = loadApp(storage ?? "local");
  if (legacy === null) {
    return;
  }
  const keyring = loadKeyring(storage);
  if (!keyring.some((entry) => entry.region === region && entry.applicationKey === legacy.applicationKey)) {
    saveKeyring(upsertEntry(keyring, { ...legacy, label: "", region }), storage);
  }
  clearApp(storage ?? "local");
}
