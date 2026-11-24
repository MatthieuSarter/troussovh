import { describe, expect, test } from "vitest";

import { ADMIN_RULES, certbotDomains, certbotRules } from "./rules";

describe("certbotRules", () => {
  test("grants the four calls certbot makes on one zone", () => {
    expect(certbotRules(["example.com"])).toEqual([
      { method: "GET", path: "/domain/zone/example.com/*" },
      { method: "POST", path: "/domain/zone/example.com/record" },
      { method: "POST", path: "/domain/zone/example.com/refresh" },
      { method: "DELETE", path: "/domain/zone/example.com/record/*" },
    ]);
  });

  test("repeats the set per domain, in the given order", () => {
    const rules = certbotRules(["b.fr", "a.fr"]);
    expect(rules).toHaveLength(8);
    expect(rules[0]?.path).toBe("/domain/zone/b.fr/*");
    expect(rules[4]?.path).toBe("/domain/zone/a.fr/*");
  });
});

describe("certbotDomains", () => {
  test("recovers the domains of certbot rules", () => {
    expect(certbotDomains(certbotRules(["exemple.fr", "autre.fr"]))).toEqual(["exemple.fr", "autre.fr"]);
  });

  test("rejects unrelated rules", () => {
    expect(certbotDomains([{ method: "GET", path: "/me" }])).toBeNull();
  });

  test("rejects an incomplete set", () => {
    expect(certbotDomains(certbotRules(["a.fr"]).slice(1))).toBeNull();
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
