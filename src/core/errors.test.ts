import { expect, test } from "vitest";

import { classifyApiError } from "./errors";

test.each([
  [null, "Failed to fetch", "network"],
  [403, "This call has not been granted", "notGranted"],
  [403, "This credential is not valid", "invalidCredential"],
  [403, "This credential does not exist", "invalidCredential"],
  [403, "Invalid application key", "invalidCredential"],
  [404, "The requested object (credentialId = 1) does not exist", "notFound"],
  [500, "Internal server error", "unknown"],
] as const)("classifyApiError(%s, %j) is %s", (status, message, kind) => {
  expect(classifyApiError(status, message)).toBe(kind);
});
