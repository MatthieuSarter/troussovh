import type { Region } from "./regions";

/**
 * Build the page's Content-Security-Policy: nothing external but the OVH API hosts.
 *
 * ponytail: inline scripts and styles are allowed because the single-file build inlines the whole bundle; switch to
 * per-build script hashes if the page ever renders untrusted HTML.
 */
export function contentSecurityPolicy(regions: readonly Region[]): string {
  const origins = [...new Set(regions.map((region) => new URL(region.apiBase).origin))];
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "font-src data:",
    "img-src data:",
    `connect-src ${origins.join(" ")}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}
