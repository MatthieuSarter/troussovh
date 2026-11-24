import { describe, expect, test } from "vitest";

import { contentSecurityPolicy } from "./csp";
import { REGIONS } from "./regions";

describe("contentSecurityPolicy", () => {
  test("allows only the OVH API hosts and inline code", () => {
    expect(contentSecurityPolicy(Object.values(REGIONS))).toBe(
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; " +
        "connect-src https://eu.api.ovh.com https://ca.api.ovh.com https://api.us.ovhcloud.com; " +
        "base-uri 'none'; form-action 'none'",
    );
  });

  test("lists a shared origin once", () => {
    const eu = REGIONS.eu;
    expect(contentSecurityPolicy([eu, { ...eu, id: "ca" }])).toContain("connect-src https://eu.api.ovh.com;");
  });
});
