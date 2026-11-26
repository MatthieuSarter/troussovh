import { describe, expect, test } from "vitest";

import { ADMIN_RULES, certbotDomains, certbotRules } from "./rules";

describe("certbotRules", () => {
  test("grants the zone listing and the five calls DNS-01 clients make on one zone", () => {
    expect(certbotRules(["example.com"])).toEqual([
      { method: "GET", path: "/domain/zone/" },
      { method: "GET", path: "/domain/zone/example.com" },
      { method: "GET", path: "/domain/zone/example.com/*" },
      { method: "POST", path: "/domain/zone/example.com/record" },
      { method: "POST", path: "/domain/zone/example.com/refresh" },
      { method: "DELETE", path: "/domain/zone/example.com/record/*" },
    ]);
  });

  test("repeats the zone set per domain, in the given order, after one zone listing", () => {
    const rules = certbotRules(["b.fr", "a.fr"]);
    expect(rules).toHaveLength(11);
    expect(rules[1]?.path).toBe("/domain/zone/b.fr");
    expect(rules[6]?.path).toBe("/domain/zone/a.fr");
  });

  test("grants nothing without a domain", () => {
    expect(certbotRules([])).toEqual([]);
  });
});

describe("certbotDomains", () => {
  test("recovers the domains of certbot rules", () => {
    expect(certbotDomains(certbotRules(["exemple.fr", "autre.fr"]))).toEqual(["exemple.fr", "autre.fr"]);
  });

  test("recovers the domains of accesses made without the zone listing, or with it unslashed", () => {
    const zoneOnly = certbotRules(["a.fr"]).slice(1);
    expect(certbotDomains(zoneOnly)).toEqual(["a.fr"]);
    expect(certbotDomains([{ method: "GET", path: "/domain/zone" }, ...zoneOnly])).toEqual(["a.fr"]);
  });

  test("recovers the domains of accesses made before the bare zone read was granted", () => {
    const legacy = certbotRules(["a.fr"]).filter((rule) => rule.path !== "/domain/zone/a.fr");
    expect(certbotDomains(legacy)).toEqual(["a.fr"]);
  });

  test("rejects a lone zone listing or bare zone read", () => {
    expect(certbotDomains([{ method: "GET", path: "/domain/zone/" }])).toBeNull();
    expect(certbotDomains([{ method: "GET", path: "/domain/zone/a.fr" }])).toBeNull();
  });

  test("rejects a bare zone read on a zone without its certbot set", () => {
    expect(certbotDomains([...certbotRules(["a.fr"]), { method: "GET", path: "/domain/zone/b.fr" }])).toBeNull();
  });

  test("rejects unrelated rules", () => {
    expect(certbotDomains([{ method: "GET", path: "/me" }])).toBeNull();
  });

  test("rejects an incomplete set", () => {
    expect(certbotDomains(certbotRules(["a.fr"]).slice(0, -1))).toBeNull();
  });

  test("rejects a certbot set with an extra right", () => {
    expect(certbotDomains([...certbotRules(["a.fr"]), { method: "PUT", path: "/domain/zone/a.fr/*" }])).toBeNull();
  });

  test("rejects an empty rule list", () => {
    expect(certbotDomains([])).toBeNull();
  });
});

test("ADMIN_RULES grants only what TroussOVH needs", () => {
  expect(ADMIN_RULES).toEqual([
    { method: "GET", path: "/me/api/credential" },
    { method: "GET", path: "/me/api/credential/*" },
    { method: "DELETE", path: "/me/api/credential/*" },
    { method: "GET", path: "/me/api/application" },
    { method: "GET", path: "/me/api/application/*" },
    { method: "DELETE", path: "/me/api/application/*" },
    { method: "GET", path: "/domain/zone" },
    { method: "GET", path: "/auth/currentCredential" },
  ]);
});
