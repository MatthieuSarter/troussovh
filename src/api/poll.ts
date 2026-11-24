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
 * Wait until the user validates the client's consumer key on the OVH page.
 *
 * Polls `GET /auth/currentCredential`, which answers 403 while the key is pending. Rejects with a `ValidationError`
 * when the key is refused or expires, on timeout or cancellation, and rethrows any other API error.
 */
export async function waitForValidation(client: OvhClient, options: WaitOptions = {}): Promise<Credential> {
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
    const credential = await currentOrPending(client);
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
 * The key's credential, or null while it cannot be read yet: OVH answers 403 until the key is validated, and a
 * network failure or server error is retried at the next poll rather than losing the key (bounded by the timeout).
 */
async function currentOrPending(client: OvhClient): Promise<Credential | null> {
  try {
    return await client.currentCredential();
  } catch (error) {
    if (error instanceof OvhApiError && (error.status === null || error.status === 403 || error.status >= 500)) {
      return null;
    }
    throw error;
  }
}
