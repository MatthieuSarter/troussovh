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
