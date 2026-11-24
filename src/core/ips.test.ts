import { describe, expect, test } from "vitest";

import { parseAllowedIps } from "./ips";

describe("parseAllowedIps", () => {
  test("empty input means no restriction", () => {
    expect(parseAllowedIps("  \n ")).toEqual({ ok: true, ips: [] });
  });

  test("accepts IPv4, IPv6 and CIDR blocks with mixed separators", () => {
    expect(parseAllowedIps(" 203.0.113.10,198.51.100.0/24 ; 2001:db8::/32\n2001:db8::1 ")).toEqual({
      ok: true,
      ips: ["203.0.113.10", "198.51.100.0/24", "2001:db8::/32", "2001:db8::1"],
    });
  });

  test("names every invalid entry", () => {
    expect(parseAllowedIps("203.0.113.10, 203.0.113.300, 10.0.0.0/33, foo")).toEqual({
      ok: false,
      invalid: ["203.0.113.300", "10.0.0.0/33", "foo"],
    });
  });

  test("rejects an IPv6 prefix over 128", () => {
    expect(parseAllowedIps("2001:db8::/129")).toEqual({ ok: false, invalid: ["2001:db8::/129"] });
  });

  test("rejects malformed addresses and prefixes", () => {
    expect(parseAllowedIps("1.2.3, 1.2.3.4.5, 01.2.3.4, 1.2.3.4/, 1.2.3.4/x, ::1/-1, :::, 1.2.3.4/8/8")).toEqual({
      ok: false,
      invalid: ["1.2.3", "1.2.3.4.5", "01.2.3.4", "1.2.3.4/", "1.2.3.4/x", "::1/-1", ":::", "1.2.3.4/8/8"],
    });
  });

  test("accepts the extreme prefixes", () => {
    expect(parseAllowedIps("0.0.0.0/0 ::/0 ::1/128 10.0.0.1/32")).toEqual({
      ok: true,
      ips: ["0.0.0.0/0", "::/0", "::1/128", "10.0.0.1/32"],
    });
  });
});

test("rejects URL syntax smuggled into an IPv6 entry", () => {
  expect(parseAllowedIps("::1]#x ::1]?x ::1]/x")).toEqual({ ok: false, invalid: ["::1]#x", "::1]?x", "::1]/x"] });
});
