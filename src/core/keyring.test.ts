import { describe, expect, test } from "vitest";

import {
  applicationViews,
  buildExport,
  entriesForRegion,
  entryName,
  isKeyringEntry,
  mergeImported,
  normalizeEntries,
  parseImport,
  rememberEntry,
  removeEntry,
  upsertEntry,
  type KeyringEntry,
} from "./keyring";
import type { Application } from "./types";

const a: KeyringEntry = { applicationKey: "AK1", applicationSecret: "AS1", label: "web", region: "eu" };
const b: KeyringEntry = { applicationKey: "AK2", applicationSecret: "AS2", label: "", region: "eu" };
const caA: KeyringEntry = { applicationKey: "AK1", applicationSecret: "CA1", label: "canada", region: "ca" };
const NOW = "2026-11-24T15:00:00.000Z";

describe("entries", () => {
  test("upsert adds, then replaces the same region and key", () => {
    const entries = upsertEntry(upsertEntry([], a), caA);
    expect(entries).toEqual([a, caA]);
    const updated = { ...a, applicationSecret: "new", label: "renamed" };
    expect(upsertEntry(entries, updated)).toEqual([updated, caA]);
  });

  test("remove targets one region only", () => {
    expect(removeEntry([a, caA, b], "eu", "AK1")).toEqual([caA, b]);
  });

  test("entriesForRegion filters", () => {
    expect(entriesForRegion([a, caA, b], "eu")).toEqual([a, b]);
  });

  test("entryName prefers the label", () => {
    expect(entryName(a)).toBe("web");
    expect(entryName(b)).toBe("AK2");
  });

  test("remember keeps the stored label when none is typed", () => {
    expect(rememberEntry([a], { ...a, applicationSecret: "new", label: " " })).toEqual([
      { ...a, applicationSecret: "new" },
    ]);
    expect(rememberEntry([a], { ...a, label: "renamed" })).toEqual([{ ...a, label: "renamed" }]);
    expect(rememberEntry([a], b)).toEqual([a, b]);
  });

  test("normalize drops invalid entries, extra fields and duplicates", () => {
    const later = { ...a, applicationSecret: "later" };
    expect(normalizeEntries([{ ...a, extra: true }, 3, b, later])).toEqual([later, b]);
  });

  test("isKeyringEntry checks every field", () => {
    expect(isKeyringEntry(a)).toBe(true);
    expect(isKeyringEntry({ ...a, applicationKey: "" })).toBe(false);
    expect(isKeyringEntry({ ...a, applicationSecret: "  " })).toBe(false);
    expect(isKeyringEntry({ ...a, region: "mars" })).toBe(false);
    expect(isKeyringEntry({ ...a, label: 3 })).toBe(false);
    expect(isKeyringEntry(null)).toBe(false);
  });
});

describe("export and import", () => {
  test("round-trip", () => {
    const text = buildExport([a, caA], NOW);
    expect(JSON.parse(text)).toEqual({ format: "troussovh-apps", version: 1, exportedAt: NOW, apps: [a, caA] });
    expect(parseImport(text)).toEqual({ ok: true, entries: [a, caA] });
  });

  test.each([
    ["{", { kind: "notJson" }],
    ['{"format":"other","version":1,"apps":[]}', { kind: "format" }],
    ['{"format":"troussovh-apps","version":2,"apps":[]}', { kind: "version", version: 2 }],
    ['{"format":"troussovh-apps","version":1}', { kind: "format" }],
    ['{"format":"troussovh-apps","apps":[]}', { kind: "format" }],
    ["[]", { kind: "format" }],
  ])("rejects %s", (text, error) => {
    expect(parseImport(text)).toEqual({ ok: false, error });
  });

  test("names the first invalid entry", () => {
    const text = JSON.stringify({
      format: "troussovh-apps",
      version: 1,
      apps: [a, { ...b, applicationSecret: "" }, { ...b, region: "mars" }],
    });
    expect(parseImport(text)).toEqual({ ok: false, error: { kind: "entry", index: 1 } });
  });

  test("merge adds new entries and updates known ones", () => {
    const imported = [{ ...a, applicationSecret: "fresh" }, caA];
    expect(mergeImported([a, b], imported)).toEqual({
      entries: [{ ...a, applicationSecret: "fresh" }, b, caA],
      added: 1,
      updated: 1,
    });
  });

  test("merge counts an entry imported twice once", () => {
    expect(mergeImported([a], [caA, caA, a, a])).toMatchObject({ added: 1, updated: 1 });
  });
});

describe("applicationViews", () => {
  const ovh = (id: number, applicationKey: string, name: string): Application => ({
    applicationId: id,
    applicationKey,
    name,
    description: "",
    status: "active",
  });

  test("merges OVH applications with the region's keyring entries", () => {
    const views = applicationViews([ovh(10, "AK1", "zeta"), ovh(11, "AK3", "alpha")], [a, b, caA], "eu", "AK3");
    expect(
      views.map(({ applicationKey, applicationId, title, source, isSessionApp }) => ({
        applicationKey,
        applicationId,
        title,
        source,
        isSessionApp,
      })),
    ).toEqual([
      { applicationKey: "AK3", applicationId: 11, title: "alpha", source: "ovh", isSessionApp: true },
      { applicationKey: "AK2", applicationId: null, title: "AK2", source: "keyring", isSessionApp: false },
      { applicationKey: "AK1", applicationId: 10, title: "zeta", source: "both", isSessionApp: false },
    ]);
    expect(views[2]?.entry).toEqual(a);
    expect(views[0]?.entry).toBeNull();
    expect(views[1]?.status).toBeNull();
  });

  test("falls back to the label when OVH gives no name", () => {
    expect(applicationViews([ovh(10, "AK1", "")], [a], "eu", "x")[0]?.title).toBe("web");
  });
});
