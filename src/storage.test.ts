import { beforeEach, describe, expect, test } from "vitest";

import {
  clearAdminKey,
  clearApp,
  loadAdminKey,
  loadApp,
  loadKeyring,
  loadRegion,
  migrateLegacyApp,
  saveAdminKey,
  saveApp,
  saveKeyring,
  saveRegion,
} from "./storage";
import type { KeyringEntry } from "./core/keyring";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("application keys", () => {
  test("round-trip through local storage", () => {
    saveApp({ applicationKey: "AK", applicationSecret: "AS" });
    expect(loadApp()).toEqual({ applicationKey: "AK", applicationSecret: "AS" });
    expect(localStorage.getItem("troussovh:app")).not.toBeNull();
    clearApp();
    expect(loadApp()).toBeNull();
  });

  test("ignore a corrupted value", () => {
    localStorage.setItem("troussovh:app", "{not json");
    expect(loadApp()).toBeNull();
    localStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: 1 }));
    expect(loadApp()).toBeNull();
  });
});

describe("admin consumer key", () => {
  test("lives in session storage only", () => {
    saveAdminKey("CK");
    expect(loadAdminKey()).toBe("CK");
    expect(sessionStorage.getItem("troussovh:admin-ck")).toBe("CK");
    expect(Object.keys(localStorage)).toEqual([]);
    clearAdminKey();
    expect(loadAdminKey()).toBeNull();
  });

  test("uses the storages passed in", () => {
    const local = new Map<string, string>();
    const fake = {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => void local.set(key, value),
      removeItem: (key: string) => void local.delete(key),
    } as Storage;
    saveAdminKey("CK", fake);
    expect(loadAdminKey(fake)).toBe("CK");
    expect(sessionStorage).toHaveLength(0);
  });
});

describe("region", () => {
  test("defaults to Europe", () => {
    expect(loadRegion()).toBe("eu");
  });

  test("round-trips a known region and ignores an unknown one", () => {
    saveRegion("ca");
    expect(loadRegion()).toBe("ca");
    localStorage.setItem("troussovh:region", "mars");
    expect(loadRegion()).toBe("eu");
  });
});

describe("blocked storage", () => {
  // Browsers that block site data throw on every storage access.
  const blocked = {
    getItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
    setItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
    removeItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
  } as unknown as Storage;

  test("reads fall back to defaults", () => {
    expect(loadApp(blocked)).toBeNull();
    expect(loadRegion(blocked)).toBe("eu");
    expect(loadAdminKey(blocked)).toBeNull();
  });

  test("writes are skipped", () => {
    expect(() => saveApp({ applicationKey: "AK", applicationSecret: "AS" }, blocked)).not.toThrow();
    expect(() => saveRegion("ca", blocked)).not.toThrow();
    expect(() => saveAdminKey("CK", blocked)).not.toThrow();
    expect(() => clearApp(blocked)).not.toThrow();
    expect(() => clearAdminKey(blocked)).not.toThrow();
  });
});

test("the session storage can be named", () => {
  sessionStorage.clear();
  saveApp({ applicationKey: "AK", applicationSecret: "AS" }, "session");
  expect(loadApp("session")).toEqual({ applicationKey: "AK", applicationSecret: "AS" });
  expect(localStorage.getItem("troussovh:app")).toBeNull();
  clearApp("session");
  expect(loadApp("session")).toBeNull();
});

describe("keyring", () => {
  const entry: KeyringEntry = { applicationKey: "AK", applicationSecret: "AS", label: "web", region: "eu" };

  test("round-trips through local storage", () => {
    saveKeyring([entry]);
    expect(loadKeyring()).toEqual([entry]);
    expect(JSON.parse(localStorage.getItem("troussovh:apps") ?? "")).toEqual([entry]);
  });

  test("an unreadable keyring is empty", () => {
    localStorage.setItem("troussovh:apps", "{");
    expect(loadKeyring()).toEqual([]);
    localStorage.setItem("troussovh:apps", JSON.stringify({ not: "a list" }));
    expect(loadKeyring()).toEqual([]);
  });

  test("invalid entries are dropped", () => {
    localStorage.setItem("troussovh:apps", JSON.stringify([entry, { applicationKey: 1 }]));
    expect(loadKeyring()).toEqual([entry]);
  });

  test("extra fields and duplicates are dropped", () => {
    localStorage.setItem("troussovh:apps", JSON.stringify([{ ...entry, extra: 1 }, entry]));
    expect(loadKeyring()).toEqual([entry]);
  });

  test("migrates the single remembered application once", () => {
    localStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "OLD", applicationSecret: "OS" }));
    migrateLegacyApp("ca");
    expect(loadKeyring()).toEqual([{ applicationKey: "OLD", applicationSecret: "OS", label: "", region: "ca" }]);
    expect(localStorage.getItem("troussovh:app")).toBeNull();
    migrateLegacyApp("ca");
    expect(loadKeyring()).toHaveLength(1);
  });

  test("migration keeps an existing entry of the same key", () => {
    saveKeyring([entry]);
    localStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "AK", applicationSecret: "older" }));
    migrateLegacyApp("eu");
    expect(loadKeyring()).toEqual([entry]);
    expect(localStorage.getItem("troussovh:app")).toBeNull();
  });

  test("migration leaves the tab's own copy alone", () => {
    sessionStorage.setItem("troussovh:app", JSON.stringify({ applicationKey: "TAB", applicationSecret: "TS" }));
    migrateLegacyApp("eu");
    expect(loadKeyring()).toEqual([]);
    expect(sessionStorage.getItem("troussovh:app")).not.toBeNull();
  });
});
