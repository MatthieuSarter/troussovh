import { describe, expect, test } from "vitest";

import { ADMIN_RULES, certbotDomains, certbotRules } from "./rules";

describe("certbotRules", () => {
  test("grants the zone listing and the four calls certbot makes on one zone", () => {
    expect(certbotRules(["example.com"])).toEqual([
      { method: "GET", path: "/domain/zone/" },
      { method: "GET", path: "/domain/zone/example.com/*" },
      { method: "POST", path: "/domain/zone/example.com/record" },
      { method: "POST", path: "/domain/zone/example.com/refresh" },
      { method: "DELETE", path: "/domain/zone/example.com/record/*" },
    ]);
  });

  test("repeats the zone set per domain, in the given order, after one zone listing", () => {
    const rules = certbotRules(["b.fr", "a.fr"]);
    expect(rules).toHaveLength(9);
    expect(rules[1]?.path).toBe("/domain/zone/b.fr/*");
    expect(rules[5]?.path).toBe("/domain/zone/a.fr/*");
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

  test("rejects a lone zone listing", () => {
    expect(certbotDomains([{ method: "GET", path: "/domain/zone/" }])).toBeNull();
  });

  test("rejects unrelated rules", () => {
    expect(certbotDomains([{ method: "GET", path: "/me" }])).toBeNull();
  });

  test("rejects an incomplete set", () => {
    expect(certbotDomains(certbotRules(["a.fr"]).slice(2))).toBeNull();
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
