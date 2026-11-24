/** Parsing of the "allowed IPs" field of a new access. */

export type IpParseResult = { ok: true; ips: string[] } | { ok: false; invalid: string[] };

const IPV4_OCTET = /^(?:0|[1-9]\d{0,2})$/;
const PREFIX = /^(?:0|[1-9]\d{0,2})$/;
/** Characters an IPv6 literal can hold (hex digits, colons, and dots of an embedded IPv4). */
const IPV6_CHARS = /^[\da-f:.]+$/i;

/**
 * Parse a list of IPv4/IPv6 addresses or CIDR blocks separated by spaces, commas, semicolons or new lines.
 *
 * Empty input means "no restriction" (an empty list). Any invalid entry makes the whole input invalid, and every
 * invalid entry is reported.
 */
export function parseAllowedIps(input: string): IpParseResult {
  const entries = input.split(/[\s,;]+/).filter((entry) => entry !== "");
  const invalid = entries.filter((entry) => !isIpOrBlock(entry));
  return invalid.length === 0 ? { ok: true, ips: entries } : { ok: false, invalid };
}

function isIpOrBlock(entry: string): boolean {
  const parts = entry.split("/");
  if (parts.length > 2) {
    return false;
  }
  const [address = "", prefix] = parts;
  const isV4 = isIpv4(address);
  if (!isV4 && !isIpv6(address)) {
    return false;
  }
  return prefix === undefined || isPrefix(prefix, isV4 ? 32 : 128);
}

function isIpv4(address: string): boolean {
  const octets = address.split(".");
  return octets.length === 4 && octets.every((octet) => IPV4_OCTET.test(octet) && Number(octet) <= 255);
}

function isIpv6(address: string): boolean {
  if (!address.includes(":") || !IPV6_CHARS.test(address)) {
    return false;
  }
  // The URL parser validates IPv6 literals; no need for a hand-written grammar.
  try {
    new URL(`http://[${address}]/`);
    return true;
  } catch {
    return false;
  }
}

function isPrefix(prefix: string, max: number): boolean {
  return PREFIX.test(prefix) && Number(prefix) <= max;
}
