import { classifyApiError, type ApiErrorKind } from "../core/errors";
import type { Region } from "../core/regions";
import { formatSignature, signaturePayload } from "../core/signature";
import type { AccessRule, Application, Credential, CredentialRequest, HttpMethod } from "../core/types";
import { sha1Hex } from "./crypto";

/** A failed OVH API call: HTTP status (null when no answer came back), OVH's message and its classification. */
export class OvhApiError extends Error {
  readonly status: number | null;
  readonly kind: ApiErrorKind;

  constructor(status: number | null, message: string) {
    super(message);
    this.name = "OvhApiError";
    this.status = status;
    this.kind = classifyApiError(status, message);
  }
}

export interface OvhClientOptions {
  region: Region;
  applicationKey: string;
  applicationSecret: string;
  /** Needed for every call but `requestCredential`. */
  consumerKey?: string;
  fetchFn?: typeof fetch;
  /** Local clock, in Unix seconds. */
  nowSeconds?: () => number;
  /** A clock the OS never adjusts (seconds from any origin), to notice when the local clock jumps. */
  monotonicSeconds?: () => number;
}

/** How far the local clock may drift from the monotonic one before the server time is read again. */
const CLOCK_JUMP_SECONDS = 5;

/** The server time delta and the clocks when it was read. */
interface TimeSync {
  delta: Promise<number>;
  wallAtSync: number;
  monotonicAtSync: number;
}

/** Minimal OVH API client: the calls TroussOVH makes, signed with the application secret and a consumer key. */
export class OvhClient {
  private readonly options: OvhClientOptions;
  private timeSync: TimeSync | null = null;

  constructor(options: OvhClientOptions) {
    this.options = options;
  }

  get region(): Region {
    return this.options.region;
  }

  get applicationKey(): string {
    return this.options.applicationKey;
  }

  get applicationSecret(): string {
    return this.options.applicationSecret;
  }

  /** The same client signing with another consumer key. */
  withConsumerKey(consumerKey: string): OvhClient {
    return new OvhClient({ ...this.options, consumerKey });
  }

  /** The same region and transport for another application, without a consumer key yet. */
  withApplication(applicationKey: string, applicationSecret: string): OvhClient {
    const { consumerKey: _dropped, ...rest } = this.options;
    return new OvhClient({ ...rest, applicationKey, applicationSecret });
  }

  /** Ask for a new consumer key with these rights; the user then validates it at `validationUrl`. Unsigned. */
  async requestCredential(
    rules: readonly AccessRule[],
    allowedIps: readonly string[] = [],
  ): Promise<CredentialRequest> {
    const body = JSON.stringify(
      allowedIps.length > 0 ? { accessRules: rules, allowedIPs: allowedIps } : { accessRules: rules },
    );
    return (await this.send("POST", "/auth/credential", body, {
      "X-Ovh-Application": this.options.applicationKey,
      "Content-Type": "application/json",
    })) as CredentialRequest;
  }

  /** The credential of the consumer key this client signs with; fails (403) while the key is not validated. */
  async currentCredential(): Promise<Credential> {
    return (await this.signed("GET", "/auth/currentCredential")) as Credential;
  }

  /** Ids of the account's credentials, or of one application's only. */
  async listCredentialIds(applicationId?: number): Promise<number[]> {
    const query = applicationId === undefined ? "" : `?applicationId=${applicationId}`;
    return (await this.signed("GET", `/me/api/credential${query}`)) as number[];
  }

  async listApplicationIds(): Promise<number[]> {
    return (await this.signed("GET", "/me/api/application")) as number[];
  }

  async getApplication(id: number): Promise<Application> {
    return (await this.signed("GET", `/me/api/application/${id}`)) as Application;
  }

  /** Delete an application at OVH, which also revokes every consumer key it signs. */
  async deleteApplication(id: number): Promise<void> {
    await this.signed("DELETE", `/me/api/application/${id}`);
  }

  async getCredential(id: number): Promise<Credential> {
    return (await this.signed("GET", `/me/api/credential/${id}`)) as Credential;
  }

  /** The application a credential belongs to, or null when it no longer exists. */
  async getCredentialApplication(id: number): Promise<Application | null> {
    try {
      return (await this.signed("GET", `/me/api/credential/${id}/application`)) as Application;
    } catch (error) {
      if (error instanceof OvhApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async deleteCredential(id: number): Promise<void> {
    await this.signed("DELETE", `/me/api/credential/${id}`);
  }

  /** Names of the account's DNS zones. */
  async listZones(): Promise<string[]> {
    return (await this.signed("GET", "/domain/zone")) as string[];
  }

  private async signed(method: HttpMethod, path: string, body = ""): Promise<unknown> {
    const { consumerKey, applicationKey, applicationSecret, region } = this.options;
    if (consumerKey === undefined) {
      throw new Error("This call needs a consumer key");
    }
    const timestamp = this.nowSeconds() + (await this.serverTimeDelta());
    const payload = signaturePayload({
      appSecret: applicationSecret,
      consumerKey,
      method,
      url: region.apiBase + path,
      body,
      timestamp,
    });
    const headers: Record<string, string> = {
      "X-Ovh-Application": applicationKey,
      "X-Ovh-Consumer": consumerKey,
      "X-Ovh-Timestamp": String(timestamp),
      "X-Ovh-Signature": formatSignature(await sha1Hex(payload)),
    };
    if (body !== "") {
      headers["Content-Type"] = "application/json";
    }
    return this.send(method, path, body, headers);
  }

  /**
   * Seconds to add to the local clock to match OVH's (signatures expire quickly). Read once, and again whenever the
   * local clock has jumped since (e.g. corrected by the OS after a sleep).
   */
  private serverTimeDelta(): Promise<number> {
    const wall = this.nowSeconds();
    const monotonic = this.monotonicSeconds();
    const sync = this.timeSync;
    const drift = sync === null ? 0 : wall - sync.wallAtSync - (monotonic - sync.monotonicAtSync);
    if (sync === null || Math.abs(drift) > CLOCK_JUMP_SECONDS) {
      const delta = this.send("GET", "/auth/time", "", {}).then((serverTime) => (serverTime as number) - wall);
      this.timeSync = { delta, wallAtSync: wall, monotonicAtSync: monotonic };
      return delta;
    }
    return sync.delta;
  }

  private nowSeconds(): number {
    return this.options.nowSeconds?.() ?? Math.floor(Date.now() / 1000);
  }

  private monotonicSeconds(): number {
    return this.options.monotonicSeconds?.() ?? globalThis.performance.now() / 1000;
  }

  private async send(
    method: HttpMethod,
    path: string,
    body: string,
    headers: Record<string, string>,
  ): Promise<unknown> {
    const fetchFn = this.options.fetchFn ?? globalThis.fetch.bind(globalThis);
    let response: Response;
    try {
      response = await fetchFn(this.options.region.apiBase + path, {
        method,
        headers,
        ...(body === "" ? {} : { body }),
      });
    } catch (error) {
      throw new OvhApiError(null, error instanceof Error ? error.message : String(error));
    }
    const text = await response.text();
    const json: unknown = parseJson(text);
    if (!response.ok) {
      const message =
        typeof json === "object" && json !== null && "message" in json && typeof json.message === "string"
          ? json.message
          : `HTTP ${response.status}`;
      throw new OvhApiError(response.status, message);
    }
    return json;
  }
}

function parseJson(text: string): unknown {
  if (text === "") {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
