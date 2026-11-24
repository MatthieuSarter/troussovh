import type { HttpMethod } from "./types";

/** The fields an OVH API signature covers. */
export interface SignatureFields {
  appSecret: string;
  consumerKey: string;
  method: HttpMethod;
  /** Full request URL, query string included. */
  url: string;
  /** Exact request body sent, "" when there is none. */
  body: string;
  /** Unix timestamp in seconds, on the OVH server's clock. */
  timestamp: number;
}

/** The string whose SHA-1 is the request signature. */
export function signaturePayload(fields: SignatureFields): string {
  return [fields.appSecret, fields.consumerKey, fields.method, fields.url, fields.body, fields.timestamp].join("+");
}

/** The `X-Ovh-Signature` header value for a hex SHA-1 digest of the payload. */
export function formatSignature(sha1Hex: string): string {
  return `$1$${sha1Hex}`;
}
