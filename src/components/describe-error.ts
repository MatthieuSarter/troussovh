import type { TFunction } from "i18next";

import { OvhApiError } from "../api/client";
import { ValidationError } from "../api/poll";

/** A user-facing, translated explanation of a failure. */
export function describeError(error: unknown, t: TFunction): string {
  if (error instanceof ValidationError) {
    return t(`validation.${error.reason}`);
  }
  if (error instanceof OvhApiError && error.kind !== "unknown") {
    return t(`errors.${error.kind}`);
  }
  return t("errors.unknown", { message: error instanceof Error ? error.message : JSON.stringify(error) });
}

/** An admin key OVH no longer accepts (expired, revoked elsewhere): the session is over, not a failure to show. */
export function isSessionLost(error: unknown): boolean {
  return error instanceof OvhApiError && error.kind === "invalidCredential";
}
