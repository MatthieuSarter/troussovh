/** Classification of OVH API failures into the cases the UI explains. */

export type ApiErrorKind = "network" | "invalidCredential" | "notGranted" | "notFound" | "unknown";

/**
 * Classify an API failure.
 *
 * Args: `status` is the HTTP status, or null when the request never got an answer; `message` is OVH's error message.
 */
export function classifyApiError(status: number | null, message: string): ApiErrorKind {
  if (status === null) {
    return "network";
  }
  if (status === 404) {
    return "notFound";
  }
  if (status === 403 && /not been granted/i.test(message)) {
    return "notGranted";
  }
  if (status === 403 && /credential|application key/i.test(message)) {
    return "invalidCredential";
  }
  return "unknown";
}
