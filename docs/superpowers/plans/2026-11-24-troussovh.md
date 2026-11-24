# TroussOVH Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single self-contained `troussovh.html` that lists, creates (certbot-scoped) and revokes OVH API consumer
keys, calling the OVH API directly from the browser.

**Architecture:** Pure logic (`src/core/`: regions, signature payload, rules, IP parsing, certbot rendering, error
classification, access view model, CSP) with no I/O; a thin API layer (`src/api/`: `fetch`-injected client, Web Crypto
SHA-1, validation polling); thin React components. Vite + `vite-plugin-singlefile` inline everything (JS, CSS, fonts)
into one HTML file.

**Tech Stack:** React 19, TypeScript, Vite, `vite-plugin-singlefile`, `react-i18next` +
`i18next-browser-languagedetector`, `@fontsource/fraunces`, Vitest + Testing Library + jsdom, oxlint + oxfmt, npm.

**Spec:** `docs/superpowers/specs/2026-11-24-troussovh-design.md` (read it first; this plan does not repeat it).

## Global Constraints

- Public repository: no reference to the owner's private forge domain, private registries or other private
  infrastructure anywhere, lockfile included. `package-lock.json` must resolve to `https://registry.npmjs.org/` only.
- No runtime resource from another server; the only network traffic is to the OVH API hosts of `REGIONS`.
- Region table (all three verified CORS-enabled for `Origin: null` on 2026-11-24):

  | id   | apiBase                           | createAppUrl                             | certbotEndpoint |
  | ---- | --------------------------------- | ---------------------------------------- | --------------- |
  | `eu` | `https://eu.api.ovh.com/1.0`      | `https://eu.api.ovh.com/createApp/`      | `ovh-eu`        |
  | `ca` | `https://ca.api.ovh.com/1.0`      | `https://ca.api.ovh.com/createApp/`      | `ovh-ca`        |
  | `us` | `https://api.us.ovhcloud.com/1.0` | `https://api.us.ovhcloud.com/createApp/` | `ovh-us`        |

- Signature: `"$1$" + sha1_hex(AS + "+" + CK + "+" + METHOD + "+" + fullUrl + "+" + body + "+" + timestamp)`;
  timestamp = local seconds + delta from `GET /auth/time` (unsigned).
- Storage keys: `troussovh:app` (localStorage, `{applicationKey, applicationSecret}`), `troussovh:region`
  (localStorage), `troussovh:admin-ck` (**sessionStorage only**), `troussovh:theme` (localStorage),
  `troussovh:lang` (localStorage, i18next detector cache).
- Published file name: `troussovh.html`, never versioned.
- Owner's standing rules: `globalThis` (never `window`/`self`); FR/EN/ES UI, fallback `en`; light/dark/auto theme,
  default auto, applied by an inline pre-paint script; dates shown in local time; 120-column formatting; oxlint/oxfmt
  only; coverage gate 80% (target 90%) on `src/core/**`, `src/api/**`, `src/storage.ts`; reports under `.reports/`;
  code, comments and docs in English; Conventional Commits with gitmoji (`feat(core): ✨ ...`).
- **Commits:** the owner must explicitly approve each commit; signed commits only. Default branch `main`.
- Never touch `CHANGELOG.md`.

## Review Focus

1. **Browser clock off by minutes** → calls must still be accepted: the client signs with the server-time delta
   (Task 3 test `uses the server time delta`).
2. **User closes, refuses or never finishes the OVH validation page** → polling stops with a clear message (refused,
   expired, timeout, cancel), never spins forever (Task 3 `waitForValidation` tests).
3. **Admin key expires or is revoked elsewhere mid-session** → the next 403 returns to the session screen with an
   "expired session" message, and the stale key is removed from sessionStorage (Task 6 test `session lost`).
4. **Credentials that are not certbot-shaped, or whose application was deleted** → listed as "Other rights" / unknown
   application, list still renders (Task 2 `toAccessView` tests, Task 3 `getCredentialApplication` 404 test).
5. **Messy IP input** (mixed separators, IPv6, CIDR, a typo among valid entries) → accepted when valid, and every
   invalid token named (Task 2 `parseAllowedIps` tests).

---

### Task 1: Project scaffold and single-file build

**Files:**

- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx` (placeholder),
  `src/core/csp.ts`, `src/core/regions.ts`, `src/core/csp.test.ts`, `.oxlintrc.json`, `.oxfmtrc.json`, `LICENSE`,
  `.gitignore`, `justfile-custom.just` (+ whatever `repo-linter lint --fix` generates: `justfile`, `.just/`,
  `.githooks/`, `psr.toml`, `.psr/`, `.forgejo/workflows/`, `sonar-project.properties`, ...)

**Interfaces:**

- Produces:
  - `type RegionId = "eu" | "ca" | "us"`; `interface Region { id: RegionId; apiBase: string; createAppUrl: string;
    certbotEndpoint: "ovh-eu" | "ovh-ca" | "ovh-us" }`; `const REGIONS: Readonly<Record<RegionId, Region>>`;
    `const DEFAULT_REGION: RegionId = "eu"` — in `src/core/regions.ts`.
  - `contentSecurityPolicy(regions: readonly Region[]): string` — in `src/core/csp.ts`.
  - npm scripts: `dev`, `build` (writes `dist/troussovh.html`), `test` (`vitest run`), `coverage`
    (`vitest run --coverage`), `lint` (`oxlint`), `format`, `format:check` (`oxfmt --check`), `typecheck` (`tsc -b`).

- [ ] **Step 1:** `git init -b main`. Create `package.json` (`"name": "troussovh"`, `"private": true`,
      `"version": "0.0.0"`, `"license": "EUPL-1.2"`, `"type": "module"`), install the stack above with npm. Copy `LICENSE`
      (EUPL-1.2 text) from `../socquette/LICENSE`. Check: `grep -c registry.npmjs.org package-lock.json` > 0 and
      `grep -vc registry.npmjs.org` finds no other `"resolved"` host.

- [ ] **Step 2: Write the failing test** `src/core/csp.test.ts`

```ts
test("allows only the OVH API hosts and inline code", () => {
  expect(contentSecurityPolicy(Object.values(REGIONS))).toBe(
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; " +
      "connect-src https://eu.api.ovh.com https://ca.api.ovh.com https://api.us.ovhcloud.com; " +
      "base-uri 'none'; form-action 'none'",
  );
});
```

- [ ] **Step 3:** Run `npx vitest run src/core/csp.test.ts` → FAIL (module missing).

- [ ] **Step 4:** Implement `regions.ts` (values from Global Constraints) and `contentSecurityPolicy` (origins taken
      from `new URL(apiBase).origin`, deduplicated, in region order). `'unsafe-inline'` is required because the single-file
      build inlines the bundle; mark it `// ponytail: inline scripts allowed; per-build script hashes if ever needed`.

- [ ] **Step 5:** Run the test → PASS.

- [ ] **Step 6:** `vite.config.ts`: plugins `react()`, `viteSingleFile()`, and a small inline plugin with
      `apply: "build"` whose `transformIndexHtml` injects
      `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(Object.values(REGIONS))}">` first in
      `<head>` (build only: the dev server needs its own scripts). Vitest config in the same file: `environment: "jsdom"`,
      coverage `provider: "v8"`, `include: ["src/core/**", "src/api/**", "src/storage.ts"]`, exclude `**/*.test.*`,
      thresholds 80 for lines/functions/branches/statements, `reportsDirectory: ".reports/coverage"`, reporters
      `text` + `lcov`. `build` script: `tsc -b && vite build && node -e "require('node:fs').renameSync('dist/index.html',
  'dist/troussovh.html')"` (`.cjs`-free: `-e` runs as CommonJS).

- [ ] **Step 7:** `index.html`: `<html lang="en">`, `<meta name="color-scheme" content="light dark">`, title
      `TroussOVH`, an inline SVG data-URI favicon (a key ring), and the pre-paint script, before any stylesheet:

```html
<script>
  (() => {
    const stored = localStorage.getItem("troussovh:theme");
    const dark = stored === "dark" || (stored !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  })();
</script>
```

- [ ] **Step 8:** `repo-linter lint --fix` (global install), then `justfile-custom.just` with
      `use_global_repo_linter := "true"` and only the recipes still missing among `build`, `dev`, `test`, `coverage`
      (each calling the npm script). Fix what `--fix` leaves (`fix-repo-linter` skill). `.gitignore` must list `dist`,
      `node_modules`, `.reports`, `.superpowers/` stays **tracked** (mockups are referenced by the spec).

- [ ] **Step 9: Verify:** `just build` → `ls dist` shows only `troussovh.html`;
      `grep -cE '(src|href)="(https?:)?//' dist/troussovh.html` → `0`; the file contains `Content-Security-Policy`.
      `just lint` → no error. Open the file from disk in a browser → placeholder renders, no console error.

- [ ] **Step 10: Commit** (after owner approval): `build: 🎉 scaffold the single-file React app`.

---

### Task 2: Pure core — rules, IPs, certbot rendering, errors, access view, signature payload

**Files:**

- Create: `src/core/types.ts`, `src/core/rules.ts`, `src/core/ips.ts`, `src/core/certbot.ts`, `src/core/errors.ts`,
  `src/core/accesses.ts`, `src/core/signature.ts`, and one `*.test.ts` beside each.

**Interfaces:**

- Produces (`src/core/types.ts`, shapes copied from the OVH API):
  - `type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH"`; `interface AccessRule { method: HttpMethod;
    path: string }`
  - `type CredentialStatus = "pendingValidation" | "validated" | "refused" | "expired"`
  - `interface Credential { credentialId: number; applicationId: number; status: CredentialStatus; creation: string;
    expiration: string | null; lastUse: string | null; rules: AccessRule[]; allowedIPs: string[] | null;
    ovhSupport: boolean }`
  - `interface Application { applicationId: number; applicationKey: string; name: string; description: string;
    status: string }`
  - `interface CredentialRequest { consumerKey: string; validationUrl: string; state: CredentialStatus }`
- `rules.ts`: `ADMIN_RULES: readonly AccessRule[]`; `certbotRules(domains: readonly string[]): AccessRule[]`;
  `certbotDomains(rules: readonly AccessRule[]): string[] | null`
- `ips.ts`: `type IpParseResult = { ok: true; ips: string[] } | { ok: false; invalid: string[] }`;
  `parseAllowedIps(input: string): IpParseResult`
- `certbot.ts`: `renderOvhIni(p: { endpoint: string; applicationKey: string; applicationSecret: string;
  consumerKey: string }): string`; `renderCertbotCommand(domains: readonly string[], credentialsPath?: string): string`
  (default `/etc/letsencrypt/ovh.ini`)
- `errors.ts`: `type ApiErrorKind = "network" | "invalidCredential" | "notGranted" | "notFound" | "unknown"`;
  `classifyApiError(status: number | null, message: string): ApiErrorKind`
- `accesses.ts`: `interface AccessView { id: number; status: CredentialStatus; domains: string[] | null;
  allowedIps: string[]; isCurrentSession: boolean; applicationName: string | null; applicationKey: string | null;
  creation: string; lastUse: string | null; expiration: string | null; rules: AccessRule[] }`;
  `toAccessView(c: Credential, app: Application | null, currentCredentialId: number | null): AccessView`;
  `sortAccesses(views: readonly AccessView[]): AccessView[]` (current session first, then newest `creation` first)
- `signature.ts`: `signaturePayload(p: { appSecret: string; consumerKey: string; method: HttpMethod; url: string;
  body: string; timestamp: number }): string`; `formatSignature(sha1Hex: string): string`

- [ ] **Step 1: Write the failing tests** (one file per module; key assertions):

```ts
// rules.test.ts
expect(certbotRules(["example.com"])).toEqual([
  { method: "GET", path: "/domain/zone/example.com/*" },
  { method: "POST", path: "/domain/zone/example.com/record" },
  { method: "POST", path: "/domain/zone/example.com/refresh" },
  { method: "DELETE", path: "/domain/zone/example.com/record/*" },
]);
expect(certbotRules(["b.fr", "a.fr"])).toHaveLength(8); // per domain, in the given order
expect(certbotDomains(certbotRules(["exemple.fr", "autre.fr"]))).toEqual(["exemple.fr", "autre.fr"]);
expect(certbotDomains([{ method: "GET", path: "/me" }])).toBeNull();
expect(certbotDomains(certbotRules(["a.fr"]).slice(1))).toBeNull(); // incomplete set
expect(certbotDomains([...certbotRules(["a.fr"]), { method: "PUT", path: "/domain/zone/a.fr/*" }])).toBeNull();
expect(ADMIN_RULES).toEqual([
  { method: "GET", path: "/me/api/credential" },
  { method: "GET", path: "/me/api/credential/*" },
  { method: "DELETE", path: "/me/api/credential/*" },
  { method: "GET", path: "/me/api/application/*" },
  { method: "GET", path: "/domain/zone" },
  { method: "GET", path: "/auth/currentCredential" },
]);

// ips.test.ts
expect(parseAllowedIps("")).toEqual({ ok: true, ips: [] });
expect(parseAllowedIps(" 203.0.113.10,198.51.100.0/24 ; 2001:db8::/32\n2001:db8::1 ")).toEqual({
  ok: true,
  ips: ["203.0.113.10", "198.51.100.0/24", "2001:db8::/32", "2001:db8::1"],
});
expect(parseAllowedIps("203.0.113.10, 203.0.113.300, 10.0.0.0/33, foo")).toEqual({
  ok: false,
  invalid: ["203.0.113.300", "10.0.0.0/33", "foo"],
});
expect(parseAllowedIps("2001:db8::/129")).toEqual({ ok: false, invalid: ["2001:db8::/129"] });

// certbot.test.ts
expect(renderOvhIni({ endpoint: "ovh-eu", applicationKey: "AK", applicationSecret: "AS", consumerKey: "CK" })).toBe(
  "dns_ovh_endpoint = ovh-eu\ndns_ovh_application_key = AK\ndns_ovh_application_secret = AS\n" +
    "dns_ovh_consumer_key = CK\n",
);
expect(renderCertbotCommand(["example.com"])).toBe(
  "certbot certonly --dns-ovh \\\n  --dns-ovh-credentials /etc/letsencrypt/ovh.ini \\\n" +
    "  -d example.com -d '*.example.com'",
);

// errors.test.ts
expect(classifyApiError(null, "Failed to fetch")).toBe("network");
expect(classifyApiError(403, "This call has not been granted")).toBe("notGranted");
expect(classifyApiError(403, "This credential is not valid")).toBe("invalidCredential");
expect(classifyApiError(403, "This credential does not exist")).toBe("invalidCredential");
expect(classifyApiError(403, "Invalid application key")).toBe("invalidCredential");
expect(classifyApiError(404, "The requested object (credentialId = 1) does not exist")).toBe("notFound");
expect(classifyApiError(500, "Internal server error")).toBe("unknown");

// accesses.test.ts — a certbot credential, one with other rules and a null app, the current session
// → domains ["example.com"] / null; applicationName "app" / null; allowedIps [] when allowedIPs is null;
//   isCurrentSession true only for currentCredentialId; sortAccesses puts the session first, then newest.

// signature.test.ts
const payload = signaturePayload({
  appSecret: "secret",
  consumerKey: "consumer",
  method: "GET",
  url: "https://eu.api.ovh.com/1.0/auth/currentCredential",
  body: "",
  timestamp: 1700000000,
});
expect(payload).toBe("secret+consumer+GET+https://eu.api.ovh.com/1.0/auth/currentCredential++1700000000");
expect(formatSignature("d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01")).toBe("$1$d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01");
```

- [ ] **Step 2:** `just test` → FAIL (modules missing).

- [ ] **Step 3:** Implement. `parseAllowedIps`: split on `/[\s,;]+/`, drop empties; IPv4 = four 0–255 decimal octets,
      optional `/0-32`; IPv6 validity via `new URL("http://[" + addr + "]")` not throwing, optional `/0-128`.
      `classifyApiError`: `null` → network; 404 → notFound; message matches `/not been granted/i` → notGranted;
      `/credential|application key/i` → invalidCredential; otherwise unknown. `certbotDomains`: group rules by domain from
      the four path shapes; return the domains (first-seen order) only if every rule belongs to a complete 4-rule set.

- [ ] **Step 4:** `just test` → PASS; `just coverage` → ≥ 90% on `src/core`.

- [ ] **Step 5: Commit** (after owner approval): `feat(core): ✨ add rules, IP parsing, certbot rendering and signing`.

---

### Task 3: API client and validation polling

**Files:**

- Create: `src/api/crypto.ts`, `src/api/client.ts`, `src/api/poll.ts`, `src/api/client.test.ts`,
  `src/api/poll.test.ts`, `src/api/crypto.test.ts`

**Interfaces:**

- Consumes: `Region` (Task 1); types, `classifyApiError`, `ApiErrorKind`, `signaturePayload`, `formatSignature`
  (Task 2).
- Produces:
  - `sha1Hex(text: string): Promise<string>` (`crypto.subtle.digest("SHA-1", ...)`, lowercase hex).
  - `class OvhApiError extends Error { readonly status: number | null; readonly kind: ApiErrorKind }`
  - `interface OvhClientOptions { region: Region; applicationKey: string; applicationSecret: string;
    consumerKey?: string; fetchFn?: typeof fetch; nowSeconds?: () => number }`
  - `class OvhClient` with: `withConsumerKey(consumerKey: string): OvhClient`;
    `requestCredential(rules: readonly AccessRule[], allowedIps?: readonly string[]): Promise<CredentialRequest>`
    (unsigned, `X-Ovh-Application` only, body `{ accessRules, allowedIPs? }`, no `redirection`);
    `currentCredential(): Promise<Credential>`; `listCredentialIds(): Promise<number[]>`;
    `getCredential(id: number): Promise<Credential>`; `getCredentialApplication(id: number): Promise<Application |
    null>` (404 → `null`); `deleteCredential(id: number): Promise<void>`; `listZones(): Promise<string[]>`.
  - `waitForValidation(client: OvhClient, opts?: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal;
    sleep?: (ms: number) => Promise<void> }): Promise<Credential>` — defaults 3000 ms / 15 min.
  - `class ValidationError extends Error { readonly reason: "refused" | "expired" | "timeout" | "cancelled" }`

- [ ] **Step 1: Write the failing tests** with a fake `fetchFn` recording requests:
  - `crypto.test.ts`: `sha1Hex("secret+consumer+GET+https://eu.api.ovh.com/1.0/auth/currentCredential++1700000000")`
    → `"d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01"`.
  - `signs GET requests`: `nowSeconds = () => 1700000000`, `/auth/time` returns `1700000000` → the
    `currentCredential` request carries `X-Ovh-Application`, `X-Ovh-Consumer: consumer`, `X-Ovh-Timestamp:
    1700000000`, `X-Ovh-Signature: $1$d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01` (AS `secret`, region `eu`).
  - `uses the server time delta`: `nowSeconds = () => 1700000000`, `/auth/time` returns `1700000300` → timestamp
    header `1700000300`; `/auth/time` fetched once for two calls.
  - `signs the exact body sent`: a POST's `X-Ovh-Signature` equals `formatSignature(await sha1Hex(payload))` built
    from the very `body` string passed to `fetch`.
  - `requestCredential` sends no signature headers and `allowedIPs` only when non-empty.
  - Errors: a 403 `{"message":"This call has not been granted"}` rejects with `OvhApiError` `{ status: 403, kind:
    "notGranted" }`; a `fetch` rejection → `kind: "network"`, `status: null`.
  - `getCredentialApplication` 404 → `null`.
  - `poll.test.ts` (instant `sleep`): 403 ×2 then `validated` → resolves; `refused` → `ValidationError("refused")`;
    `expired` → `"expired"`; always 403 with `timeoutMs` reached → `"timeout"`; aborted signal → `"cancelled"`; a
    500 → rethrows the `OvhApiError`.

- [ ] **Step 2:** `just test` → FAIL.
- [ ] **Step 3:** Implement. Full URL = `region.apiBase + path` (paths start with `/`); JSON bodies serialized once.
      Polling treats `OvhApiError` with status 403 as "still pending".
- [ ] **Step 4:** `just test` → PASS; `just coverage` → ≥ 90% on `src/api`.
- [ ] **Step 5: Commit** (after owner approval): `feat(api): ✨ add the signed OVH client and validation polling`.

---

### Task 4: Storage, i18n, theme, look

**Files:**

- Create: `src/storage.ts`, `src/storage.test.ts`, `src/i18n.ts`, `src/locales/{en,fr,es}.json`,
  `src/locales/locales.test.ts`, `src/theme.tsx`, `src/styles.css`
- Modify: `src/main.tsx`

**Interfaces:**

- Produces:
  - `storage.ts` (each takes `storage: Storage` defaulting to `globalThis.localStorage` / `sessionStorage`):
    `loadApp(): StoredApp | null`, `saveApp(app: StoredApp): void`, `clearApp(): void`,
    `loadRegion(): RegionId` (unknown value → `DEFAULT_REGION`), `saveRegion(id: RegionId): void`,
    `loadAdminKey(): string | null`, `saveAdminKey(ck: string): void`, `clearAdminKey(): void`, with
    `interface StoredApp { applicationKey: string; applicationSecret: string }`.
  - `theme.tsx`: `type ThemeChoice = "light" | "dark" | "auto"`; `ThemeProvider`; `useTheme(): { choice: ThemeChoice;
    setChoice(c: ThemeChoice): void }` — toggles the `dark` class on `<html>`, follows `prefers-color-scheme` changes
    while on `auto`, same key as the pre-paint script.
  - `i18n.ts`: i18next with the detector (`order: ["localStorage", "navigator"]`, `lookupLocalStorage:
    "troussovh:lang"`, `caches: ["localStorage"]`), `fallbackLng: "en"`, `supportedLngs: ["en", "fr", "es"]`.
    Translation keys namespaced by screen (`header.*`, `session.*`, `list.*`, `create.*`, `revoke.*`, `errors.*`).

- [ ] **Step 1: Write the failing tests:** `storage.test.ts` (round-trips; admin key written to the session storage
      passed in, never to the local one; corrupted `troussovh:app` JSON → `null`; unknown region → `"eu"`);
      `locales.test.ts` (the three files have identical flattened key sets and no empty value).
- [ ] **Step 2:** `just test` → FAIL.
- [ ] **Step 3:** Implement. Locale files start with the keys the later tasks need (they will add more, keeping
      parity). `styles.css`: direction A — CSS custom properties for light (paper `#f6f1e7`, ink `#2b2418`, brass
      `#b07d2b`, card `#fffaf0`, line `#d8cbb2`, ok `#3d7a3a`, danger `#b4442f`) and a `.dark` palette (dark leather and
      brass, builder's colors, WCAG AA contrast); titles in Fraunces 600 (`@fontsource/fraunces/latin-600.css`), body in
      `system-ui`; key-tag card with ring (see `.superpowers/brainstorm/*/content/visual-style.html`, option A).
- [ ] **Step 4:** `just test` → PASS.
- [ ] **Step 5: Commit** (after owner approval): `feat(ui): ✨ add storage, translations and the trousseau theme`.

---

### Task 5: Header and admin session

**Files:**

- Create: `src/components/Header.tsx`, `src/components/SessionScreen.tsx`, `src/session.ts`,
  `src/components/SessionScreen.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**

- Consumes: `OvhClient`, `waitForValidation`, `ValidationError`, `ADMIN_RULES`, storage functions, `useTheme`.
- Produces:
  - `App` props: `{ fetchFn?: typeof fetch; openUrl?: (url: string) => void }` (defaults `globalThis.fetch`,
    `url => globalThis.open(url, "_blank", "noopener")`) so tests can inject them.
  - `session.ts`: `interface AdminSession { client: OvhClient; credential: Credential }`.
  - `SessionScreen` props: `{ region: Region; fetchFn: typeof fetch; openUrl: (url: string) => void;
    notice?: "expired"; onOpened(session: AdminSession): void }`.
  - `Header` props: `{ region: RegionId; onRegionChange(id: RegionId): void; session: AdminSession | null;
    onCloseSession(): void }` (region select disabled while a session is open).

- [ ] **Step 1: Write the failing test** `SessionScreen.test.tsx`: fill AK/AS, click "open session" → fake fetch
      receives `POST /auth/credential` with `ADMIN_RULES`; `openUrl` is called with the returned `validationUrl`; once
      `/auth/currentCredential` answers `validated`, `onOpened` is called and the CK is in `sessionStorage`; with
      "remember" unchecked, `troussovh:app` is absent from `localStorage`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement per spec §5.1: remembered AK/AS prefilled; link to `region.createAppUrl`; hint to pick a
      short validity on the OVH page; waiting state with cancel; `ValidationError` reasons shown via `errors.*`. `App`
      restores a session from `loadAdminKey()` + `loadApp()` by calling `currentCredential()` (failure → clear key,
      session screen). Header: logo "Trouss**OVH**", region / language / theme (light, dark, auto) selectors, remaining
      validity (`expiration`, local time), "close session" → `deleteCredential(ownId)` then `clearAdminKey()` (clear even
      if the delete fails).
- [ ] **Step 4:** Run → PASS. Manual check with a real OVH account: open a session, reload the tab (session kept),
      close the tab and reopen the file (session gone, AK/AS remembered).
- [ ] **Step 5: Commit** (after owner approval): `feat(session): ✨ open and close the admin session`.

---

### Task 6: Access list, details and revoke

**Files:**

- Create: `src/components/AccessList.tsx`, `src/components/AccessTag.tsx`, `src/components/RevokeDialog.tsx`,
  `src/components/AccessList.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**

- Consumes: `AdminSession`, `toAccessView`, `sortAccesses`, `AccessView`, `OvhApiError`.
- Produces: `AccessList` props `{ session: AdminSession; onSessionLost(): void; onCreate(): void; refreshToken:
  number }` (bumping `refreshToken` reloads the list).

- [ ] **Step 1: Write the failing tests** `AccessList.test.tsx`:
  - renders a certbot access titled by its domains, an "Other rights" access, and the current session labelled
    "this session" with no revoke button;
  - revoke → native `<dialog>` naming the domains and "cannot be undone" → confirm sends
    `DELETE /me/api/credential/{id}` and the tag disappears; cancel sends nothing;
  - **session lost:** the list call answers 403 `This credential is not valid` → `onSessionLost` called.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement: fetch ids, then details + application with at most 5 requests in flight; grid of key tags
      (status, id, IPs or "all", last use, expiration "never" when null, dates via `Intl.DateTimeFormat` in the UI
      language); "Details" expands rules, application name/key, creation date; the trailing dashed "New access" tag calls
      `onCreate`. `App`: `onSessionLost` → `clearAdminKey()`, session screen with `notice="expired"`.
- [ ] **Step 4:** Run → PASS. Manual check: revoke a throwaway access on a real account.
- [ ] **Step 5: Commit** (after owner approval): `feat(list): ✨ list, detail and revoke accesses`.

---

### Task 7: Create a certbot access

**Files:**

- Create: `src/components/CreateAccess.tsx`, `src/components/CopyBlock.tsx`, `src/components/CreateAccess.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**

- Consumes: `AdminSession`, `OvhClient`, `certbotRules`, `parseAllowedIps`, `renderOvhIni`, `renderCertbotCommand`,
  `waitForValidation`, `ValidationError`, `Region`.
- Produces: `CreateAccess` props `{ session: AdminSession; region: Region; stored: StoredApp; openUrl(url: string):
  void; onDone(): void; onCancel(): void }`; `CopyBlock` props `{ text: string; downloadName?: string }`.

- [ ] **Step 1: Write the failing tests** `CreateAccess.test.tsx`:
  - zones from `GET /domain/zone` shown as toggles; submit disabled with no domain selected;
  - the rules preview equals `certbotRules(selected)`;
  - IP field `"203.0.113.10, nope"` → error naming `nope`, submit disabled;
  - "another application" requires both AK and AS; the credential request then carries that AK;
  - happy path: `POST /auth/credential` with the rules and `allowedIPs`, `openUrl(validationUrl)`, the "Unlimited"
    reminder is visible while waiting, then the result shows `renderOvhIni(...)` with `ovh-eu`, the AK/AS used and the
    new CK, the "never shown again" warning and `renderCertbotCommand(selected)`;
  - a refused validation shows the refused message and lets the user go back to the form.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement per spec §5.3 (three steps: form → waiting → result) in a native `<dialog>`. Polling uses
      `session.client`'s region with the new CK and the chosen app's AS (`new OvhClient({ ...,
  consumerKey })`). `CopyBlock`: `<pre>` + "Copy" (`navigator.clipboard.writeText`, on failure select the text and
      say "press Ctrl+C") + optional "Download" (`Blob` + `<a download>`). Closing the result calls `onDone` (list
      refreshes).
- [ ] **Step 4:** Run → PASS; `just coverage` ≥ 80% (target 90%).
- [ ] **Step 5: Manual end-to-end check (owner's machine):** create an access for one real domain, put the `ovh.ini`
      on a host and run `certbot certonly --dns-ovh --dry-run ...` → success with these minimal rules; note the
      `certbot` / `certbot-dns-ovh` / `dns-lexicon` versions used.
- [ ] **Step 6: Commit** (after owner approval): `feat(create): ✨ create certbot accesses with minimal rights`.

---

### Task 8: Documentation and release pipeline

**Files:**

- Create: `README.md`, `AGENTS.md`, `docs/architecture.md`, `docs/development.md`, `docs/configuration.md`,
  `docs/user-guide.md`
- Create/Modify: `.forgejo/workflows/release.yaml` (custom), `repo-linter.toml`

**Interfaces:**

- Consumes: the generated `release.yaml` from Task 1 (check → sonar → psr release → sync jobs).

- [ ] **Step 1:** Docs. README: what it does, screenshot-free quick start (download `troussovh.html` from the GitHub
      or GitLab releases, open it, create an OVH application, open a session), "unofficial, not affiliated with OVHcloud".
      `docs/user-guide.md`: session flow (short validity), creating an access ("Unlimited" validity, the CK is shown only
      once), `ovh.ini` permissions (600), revoke, the Chromium shared-`file://`-storage note (spec §5.1), the minimum
      `dns-lexicon` version (the one that queries `/domain/zone/{domain}/status` directly; find it in the dns-lexicon
      changelog and confirm against Task 7 Step 5). `docs/configuration.md`: nothing to configure besides the UI;
      storage keys. `docs/architecture.md`: core / api / components split, single-file build, CSP. `docs/development.md`:
      just recipes, tests, coverage, release. `AGENTS.md` (agent-only, concise, like Socquette's): spec + plan paths;
      public-project rule; `src/core` stays pure; every user-visible string goes through the locale files (en/fr/es parity
      test); quality gate `just lint`, `just test`, `just coverage`.

- [ ] **Step 2:** CI. Copy the generated `release.yaml` and add a `release-assets` job, `needs: [release, sync]`,
      `if: needs.release.outputs.new-version == 'true'`: checkout tag `v${version}`, `npm ci`, `npm run build`, then
      attach `dist/troussovh.html`:
  - forge release: same API calls as Socquette's `binaries` job (`${{ forgejo.server_url }}/api/v1/...`,
    `secrets.RELEASE_TOKEN`);
  - GitHub: `POST https://api.github.com/repos/${{ vars.SYNC_GITHUB_USER }}/${{ forgejo.event.repository.name }}/releases`
    (`tag_name`, `name`), then upload to `https://uploads.github.com/.../releases/{id}/assets?name=troussovh.html`
    (`secrets.SYNC_GITHUB_TOKEN`);
  - GitLab: project `${{ vars.SYNC_GITLAB_USER }}/<repo>` URL-encoded; `POST /api/v4/projects/:id/uploads`, then
    `POST /api/v4/projects/:id/releases` with `assets.links` to the uploaded file (`secrets.SYNC_GITLAB_TOKEN`).
    Add `release.yaml` to `[rules_settings.forgejo-workflows] excluded_files` in `repo-linter.toml` (the owner's rule
    for custom workflows replacing a standard one). No private host name in the file: only `forgejo.server_url`,
    `vars.*`, `secrets.*` and public api.github.com / gitlab.com URLs.

- [ ] **Step 3: Verify:** `just lint` → no error; `git grep -nIiE "$PRIVATE_PATTERN"` (the private domains, kept outside the repository) → no match (lockfile
      included); `actionlint`-style dry read of the workflow by the owner before the first release.
- [ ] **Step 4: Commit** (after owner approval): `docs: 📝 add the project documentation` and
      `ci(release): 👷 attach troussovh.html to the GitHub and GitLab releases`.
