import type { OvhClient } from "./api/client";
import type { Credential } from "./core/types";

/** An open admin session: a client signing with the validated admin key, and that key's own credential. */
export interface AdminSession {
  client: OvhClient;
  credential: Credential;
}
