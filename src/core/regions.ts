/** OVHcloud API regions: where to send API calls and how certbot names each endpoint. */

export type RegionId = "eu" | "ca" | "us";

export interface Region {
  readonly id: RegionId;
  /** API base URL, without a trailing slash: API paths are appended to it. */
  readonly apiBase: string;
  /** Page where the user creates an OVH application (Application Key / Secret). */
  readonly createAppUrl: string;
  /** Value of certbot's `dns_ovh_endpoint` setting. */
  readonly certbotEndpoint: "ovh-eu" | "ovh-ca" | "ovh-us";
}

export const REGIONS: Readonly<Record<RegionId, Region>> = {
  eu: {
    id: "eu",
    apiBase: "https://eu.api.ovh.com/1.0",
    createAppUrl: "https://eu.api.ovh.com/createApp/",
    certbotEndpoint: "ovh-eu",
  },
  ca: {
    id: "ca",
    apiBase: "https://ca.api.ovh.com/1.0",
    createAppUrl: "https://ca.api.ovh.com/createApp/",
    certbotEndpoint: "ovh-ca",
  },
  us: {
    id: "us",
    apiBase: "https://api.us.ovhcloud.com/1.0",
    createAppUrl: "https://api.us.ovhcloud.com/createApp/",
    certbotEndpoint: "ovh-us",
  },
};

export const DEFAULT_REGION: RegionId = "eu";
