import type { AccessRule } from "./types";

/** Rights of TroussOVH's own admin consumer key: manage credentials and applications, list DNS zones. */
export const ADMIN_RULES: readonly AccessRule[] = [
  { method: "GET", path: "/me/api/credential" },
  { method: "GET", path: "/me/api/credential/*" },
  { method: "DELETE", path: "/me/api/credential/*" },
  { method: "GET", path: "/me/api/application" },
  { method: "GET", path: "/me/api/application/*" },
  { method: "DELETE", path: "/me/api/application/*" },
  { method: "GET", path: "/domain/zone" },
  { method: "GET", path: "/auth/currentCredential" },
];

/**
 * The calls DNS-01 clients make on one zone, as rule templates over the zone's base path.
 *
 * The bare zone read is what Stalwart (dns-update) checks first; OVH's `/*` does not cover the zone path itself.
 */
const CERTBOT_RULE_TEMPLATES: readonly AccessRule[] = [
  { method: "GET", path: "" },
  { method: "GET", path: "/*" },
  { method: "POST", path: "/record" },
  { method: "POST", path: "/refresh" },
  { method: "DELETE", path: "/record/*" },
];

const ZONE_PATH_PREFIX = "/domain/zone/";

/** Zone listing that dns-lexicon before 3.26.0 calls first; it only reveals the account's zone names. */
const ZONE_LISTING_RULE: AccessRule = { method: "GET", path: ZONE_PATH_PREFIX };

/** Minimal rights for certbot to answer DNS-01 challenges on the given zones, in the given order. */
export function certbotRules(domains: readonly string[]): AccessRule[] {
  return domains.length === 0 ? [] : [ZONE_LISTING_RULE, ...zoneRules(domains)];
}

/** The per-zone part of certbot's rights. */
function zoneRules(domains: readonly string[]): AccessRule[] {
  return domains.flatMap((domain) =>
    CERTBOT_RULE_TEMPLATES.map((rule) => ({ method: rule.method, path: `${ZONE_PATH_PREFIX}${domain}${rule.path}` })),
  );
}

/** Whether a rule is the zone listing, with or without its trailing slash. */
function isZoneListing(rule: AccessRule): boolean {
  return rule.method === "GET" && (rule.path === ZONE_PATH_PREFIX || rule.path === "/domain/zone");
}

/** The zone a bare zone read (`GET /domain/zone/D`) targets, null for any other rule. */
function zoneReadDomain(rule: AccessRule): string | null {
  const domain = rule.path.slice(ZONE_PATH_PREFIX.length);
  return rule.method === "GET" && rule.path.startsWith(ZONE_PATH_PREFIX) && domain !== "" && !domain.includes("/")
    ? domain
    : null;
}

/**
 * Find the domains of a certbot credential.
 *
 * Returns the domains (first-seen order) when the rules are exactly complete certbot rule sets, null otherwise. The
 * zone listing (accesses made for dns-lexicon 3.26.0+ lack it) and the bare zone reads (older accesses lack them) are
 * optional.
 */
export function certbotDomains(allRules: readonly AccessRule[]): string[] | null {
  const zoneReads = allRules.map(zoneReadDomain).filter((domain) => domain !== null);
  const rules = allRules.filter((rule) => !isZoneListing(rule) && zoneReadDomain(rule) === null);
  const domains: string[] = [];
  for (const rule of rules) {
    const domain = certbotRuleDomain(rule);
    if (domain === null) {
      return null;
    }
    if (!domains.includes(domain)) {
      domains.push(domain);
    }
  }
  if (domains.length === 0) {
    return null;
  }
  const expected = zoneRules(domains).filter((rule) => zoneReadDomain(rule) === null);
  const isExact =
    expected.length === rules.length &&
    expected.every((rule) => rules.some((other) => other.method === rule.method && other.path === rule.path)) &&
    zoneReads.every((domain) => domains.includes(domain));
  return isExact ? domains : null;
}

/** The domain a rule targets when it matches one of the certbot rule templates, null otherwise. */
function certbotRuleDomain(rule: AccessRule): string | null {
  if (!rule.path.startsWith(ZONE_PATH_PREFIX)) {
    return null;
  }
  const rest = rule.path.slice(ZONE_PATH_PREFIX.length);
  for (const template of CERTBOT_RULE_TEMPLATES) {
    if (rule.method === template.method && rest.endsWith(template.path)) {
      const domain = rest.slice(0, -template.path.length);
      if (domain !== "" && !domain.includes("/")) {
        return domain;
      }
    }
  }
  return null;
}
