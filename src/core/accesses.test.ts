import { describe, expect, test } from "vitest";

import { isRequestedCredential, sortAccesses, toAccessView } from "./accesses";
import { certbotRules } from "./rules";
import type { Application, Credential } from "./types";

function credential(overrides: Partial<Credential>): Credential {
  return {
    credentialId: 1,
    applicationId: 10,
    status: "validated",
    creation: "2026-09-03T10:00:00+02:00",
    expiration: null,
    lastUse: null,
    rules: [],
    allowedIPs: null,
    ovhSupport: false,
    ...overrides,
  };
}

const app: Application = {
  applicationId: 10,
  applicationKey: "AK",
  name: "app",
  description: "",
  status: "active",
};

describe("toAccessView", () => {
  test("titles a certbot access by its domains", () => {
    const view = toAccessView(
      credential({ rules: certbotRules(["example.com"]), allowedIPs: ["203.0.113.10"] }),
      app,
      null,
    );
    expect(view).toMatchObject({
      id: 1,
      domains: ["example.com"],
      allowedIps: ["203.0.113.10"],
      applicationName: "app",
      applicationKey: "AK",
      isCurrentSession: false,
    });
  });

  test("keeps other rights untitled and tolerates a deleted application", () => {
    const view = toAccessView(credential({ rules: [{ method: "GET", path: "/me" }] }), null, null);
    expect(view).toMatchObject({ domains: null, applicationName: null, applicationKey: null, allowedIps: [] });
  });

  test("flags the current admin session", () => {
    expect(toAccessView(credential({ credentialId: 7 }), app, 7).isCurrentSession).toBe(true);
    expect(toAccessView(credential({ credentialId: 8 }), app, 7).isCurrentSession).toBe(false);
  });
});

test("sortAccesses puts the session first, then the newest", () => {
  const views = [
    toAccessView(credential({ credentialId: 1, creation: "2026-01-01T00:00:00Z" }), app, 3),
    toAccessView(credential({ credentialId: 2, creation: "2026-06-01T00:00:00Z" }), app, 3),
    toAccessView(credential({ credentialId: 3, creation: "2025-01-01T00:00:00Z" }), app, 3),
  ];
  expect(sortAccesses(views).map((view) => view.id)).toEqual([3, 2, 1]);
  expect(views.map((view) => view.id)).toEqual([1, 2, 3]);
});

describe("isRequestedCredential", () => {
  const rules = certbotRules(["example.com"]);

  test("matches the same rules and IPs, whatever their order and the /32 or /128 suffix", () => {
    const found = credential({ rules: rules.toReversed(), allowedIPs: ["203.0.113.10/32", "2001:db8::1/128"] });
    expect(isRequestedCredential(found, rules, ["2001:db8::1", "203.0.113.10"])).toBe(true);
  });

  test("rejects other rules or other IPs", () => {
    expect(isRequestedCredential(credential({ rules, allowedIPs: ["198.51.100.1"] }), rules, ["203.0.113.10"])).toBe(
      false,
    );
    expect(
      isRequestedCredential(credential({ rules: certbotRules(["other.fr"]), allowedIPs: ["203.0.113.10"] }), rules, [
        "203.0.113.10",
      ]),
    ).toBe(false);
    expect(isRequestedCredential(credential({ rules, allowedIPs: null }), rules, ["203.0.113.10"])).toBe(false);
  });
});
