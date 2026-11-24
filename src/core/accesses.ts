import { certbotDomains } from "./rules";
import type { AccessRule, Application, Credential, CredentialStatus } from "./types";

/** What the access list shows for one credential. */
export interface AccessView {
  id: number;
  status: CredentialStatus;
  /** The certbot domains, or null when the rules are not a certbot access ("Other rights"). */
  domains: string[] | null;
  /** Allowed client IPs/blocks; empty means any IP. */
  allowedIps: string[];
  isCurrentSession: boolean;
  /** Null when the application could not be read (e.g. it was deleted). */
  applicationName: string | null;
  applicationKey: string | null;
  creation: string;
  lastUse: string | null;
  expiration: string | null;
  rules: AccessRule[];
}

/** Build the view of a credential, given its application (if known) and the admin session's own credential id. */
export function toAccessView(
  credential: Credential,
  application: Application | null,
  currentCredentialId: number | null,
): AccessView {
  return {
    id: credential.credentialId,
    status: credential.status,
    domains: certbotDomains(credential.rules),
    allowedIps: credential.allowedIPs ?? [],
    isCurrentSession: credential.credentialId === currentCredentialId,
    applicationName: application?.name ?? null,
    applicationKey: application?.applicationKey ?? null,
    creation: credential.creation,
    lastUse: credential.lastUse,
    expiration: credential.expiration,
    rules: credential.rules,
  };
}

/** Current session first, then the most recently created accesses. Returns a new array. */
export function sortAccesses(views: readonly AccessView[]): AccessView[] {
  return views.toSorted(
    (a, b) =>
      Number(b.isCurrentSession) - Number(a.isCurrentSession) || Date.parse(b.creation) - Date.parse(a.creation),
  );
}

/** An address as a block: a lone IPv4 is its /32, a lone IPv6 its /128 (OVH may return either form). */
function asBlock(ip: string): string {
  if (ip.includes("/")) {
    return ip.toLowerCase();
  }
  return `${ip.toLowerCase()}/${ip.includes(":") ? 128 : 32}`;
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  const set = new Set(left);
  return set.size === new Set(right).size && right.every((item) => set.has(item));
}

/** Tell whether a credential is the one requested with these rules and allowed IPs (order and IP form aside). */
export function isRequestedCredential(
  credential: Credential,
  rules: readonly AccessRule[],
  allowedIps: readonly string[],
): boolean {
  const ruleKey = (rule: AccessRule) => `${rule.method} ${rule.path}`;
  return (
    sameSet(credential.rules.map(ruleKey), rules.map(ruleKey)) &&
    sameSet((credential.allowedIPs ?? []).map(asBlock), allowedIps.map(asBlock))
  );
}
