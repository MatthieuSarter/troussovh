/** What TroussOVH keeps in the browser: AK/AS and region (local storage), the admin key (session storage only). */
import { DEFAULT_REGION, REGIONS, type RegionId } from "./core/regions";

export interface StoredApp {
  applicationKey: string;
  applicationSecret: string;
}

const APP_KEY = "troussovh:app";
const REGION_KEY = "troussovh:region";
const ADMIN_KEY = "troussovh:admin-ck";

export function loadApp(storage: Storage = globalThis.localStorage): StoredApp | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(APP_KEY) ?? "null");
    if (
      typeof value === "object" &&
      value !== null &&
      "applicationKey" in value &&
      "applicationSecret" in value &&
      typeof value.applicationKey === "string" &&
      typeof value.applicationSecret === "string"
    ) {
      return { applicationKey: value.applicationKey, applicationSecret: value.applicationSecret };
    }
  } catch {
    // A corrupted value is treated as absent.
  }
  return null;
}

export function saveApp(app: StoredApp, storage: Storage = globalThis.localStorage): void {
  storage.setItem(APP_KEY, JSON.stringify(app));
}

export function clearApp(storage: Storage = globalThis.localStorage): void {
  storage.removeItem(APP_KEY);
}

export function loadRegion(storage: Storage = globalThis.localStorage): RegionId {
  const value = storage.getItem(REGION_KEY);
  return value !== null && Object.hasOwn(REGIONS, value) ? (value as RegionId) : DEFAULT_REGION;
}

export function saveRegion(id: RegionId, storage: Storage = globalThis.localStorage): void {
  storage.setItem(REGION_KEY, id);
}

/** The admin consumer key: session storage only, so it never outlives the browser tab. */
export function loadAdminKey(storage: Storage = globalThis.sessionStorage): string | null {
  return storage.getItem(ADMIN_KEY);
}

export function saveAdminKey(consumerKey: string, storage: Storage = globalThis.sessionStorage): void {
  storage.setItem(ADMIN_KEY, consumerKey);
}

export function clearAdminKey(storage: Storage = globalThis.sessionStorage): void {
  storage.removeItem(ADMIN_KEY);
}
