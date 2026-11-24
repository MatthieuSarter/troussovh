import type { Credential } from "../core/types";
import { OvhApiError, type OvhClient } from "./client";

/** Why waiting for a consumer key's validation stopped without success. */
export type ValidationFailure = "refused" | "expired" | "timeout" | "cancelled";

export class ValidationError extends Error {
  readonly reason: ValidationFailure;

  constructor(reason: ValidationFailure) {
    super(`Consumer key validation ${reason}`);
    this.name = "ValidationError";
    this.reason = reason;
  }
}

export interface WaitOptions {
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  /** Clock in milliseconds, for the timeout. */
  now?: () => number;
}

const DEFAULT_INTERVAL_MS = 3000;
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * Poll `read` until it yields a validated credential. `read` answers null while there is nothing to decide yet.
 * Rejects with a `ValidationError` when the credential is refused or expires, on timeout or cancellation, and
 * rethrows any error `read` throws.
 */
async function pollUntilValidated(read: () => Promise<Credential | null>, options: WaitOptions): Promise<Credential> {
  const {
    intervalMs = DEFAULT_INTERVAL_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
  } = options;
  const start = now();
  // One poll, then the next one after a pause: polls are sequential by nature.
  async function poll(): Promise<Credential> {
    if (signal?.aborted) {
      throw new ValidationError("cancelled");
    }
    const credential = await read();
    // Cancelled while the request was in flight: the user no longer wants this key.
    if (signal?.aborted) {
      throw new ValidationError("cancelled");
    }
    if (credential?.status === "validated") {
      return credential;
    }
    if (credential?.status === "refused" || credential?.status === "expired") {
      throw new ValidationError(credential.status);
    }
    await sleep(intervalMs);
    if (signal?.aborted) {
      throw new ValidationError("cancelled");
    }
    if (now() - start >= timeoutMs) {
      throw new ValidationError("timeout");
    }
    return poll();
  }
  return poll();
}

/**
 * Wait until the user validates the client's consumer key on the OVH page.
 *
 * Polls `GET /auth/currentCredential` with the key itself, which answers 403 while the key is pending. Only usable
 * when the key may be used from this browser: see `waitForNewCredential` for a key restricted to other IPs.
 */
export async function waitForValidation(client: OvhClient, options: WaitOptions = {}): Promise<Credential> {
  return pollUntilValidated(() => currentOrPending(client), options);
}

export interface NewCredentialOptions extends WaitOptions {
  /** Credential ids the account had before the key was requested. */
  knownIds: ReadonlySet<number>;
  /** Tell whether a new credential is the one requested (same rights, same allowed IPs). */
  matches: (credential: Credential) => boolean;
}

/**
 * Wait until a consumer key requested with `allowedIPs` is validated, watching the account through the admin key.
 *
 * Such a key cannot read its own credential from this browser (its IP is not allowed, so OVH answers 403 forever):
 * the admin key lists the account's credentials instead, until a new one matching the request shows up validated.
 */
export async function waitForNewCredential(admin: OvhClient, options: NewCredentialOptions): Promise<Credential> {
  const { knownIds, matches } = options;
  async function read(): Promise<Credential | null> {
    try {
      const fresh = (await admin.listCredentialIds()).filter((id) => !knownIds.has(id));
      for (const id of fresh) {
        const credential = await admin.getCredential(id);
        if (matches(credential)) {
          return credential;
        }
      }
      return null;
    } catch (error) {
      if (isTransient(error)) {
        return null;
      }
      throw error;
    }
  }
  return pollUntilValidated(read, options);
}

/** A failure worth retrying at the next poll: no answer (network) or a server error. */
function isTransient(error: unknown): boolean {
  return error instanceof OvhApiError && (error.status === null || error.status >= 500);
}

/**
 * The key's credential, or null while it cannot be read yet: OVH answers 403 until the key is validated, and a
 * network failure or server error is retried at the next poll rather than losing the key (bounded by the timeout).
 */
async function currentOrPending(client: OvhClient): Promise<Credential | null> {
  try {
    return await client.currentCredential();
  } catch (error) {
    if (isTransient(error) || (error instanceof OvhApiError && error.status === 403)) {
      return null;
    }
    throw error;
  }
}
