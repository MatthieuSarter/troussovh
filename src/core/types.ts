/** Shapes of the OVH API objects TroussOVH reads and writes, as the API returns them. */

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

/** One access rule of a consumer key: an HTTP method on a path, `*` matching any suffix. */
export interface AccessRule {
  method: HttpMethod;
  path: string;
}

export type CredentialStatus = "pendingValidation" | "validated" | "refused" | "expired";

/** A consumer key as `GET /me/api/credential/{id}` returns it (the key itself is never returned). */
export interface Credential {
  credentialId: number;
  applicationId: number;
  status: CredentialStatus;
  creation: string;
  expiration: string | null;
  lastUse: string | null;
  rules: AccessRule[];
  allowedIPs: string[] | null;
  ovhSupport: boolean;
}

/** An OVH application (Application Key / Secret pair), as `GET /me/api/credential/{id}/application` returns it. */
export interface Application {
  applicationId: number;
  applicationKey: string;
  name: string;
  description: string;
  status: string;
}

/** Answer of `POST /auth/credential`: the new consumer key and the page where the user validates it. */
export interface CredentialRequest {
  consumerKey: string;
  validationUrl: string;
  state: CredentialStatus;
}
