# TroussOVH—design

Date: 2026-11-24 · Status: approved by the owner

Notation: **(owner)** = decided by the owner; **(Claude's call)** = a default chosen during brainstorming that the owner
can still override; **(builder's call)** = left open on purpose.

## 1. Intent

**TroussOVH** is a small, good-looking web client for the OVHcloud API. For now it does one job: manage the API
credentials (`OVH_APPLICATION_KEY` / `OVH_APPLICATION_SECRET` / `OVH_CONSUMER_KEY`) that certbot's `dns-ovh` plugin
needs to answer DNS-01 challenges for domains hosted at OVH **(owner)**. The name plays on _trousseau_ (a key ring)
**(owner)**.

It ships as **one standalone HTML file**, so it is easy to use and to distribute: download it from the GitHub or GitLab
releases, open it in a browser, done **(owner)**. There is no server: the page calls the OVH API directly from the browser.

The project is **public**: it is developed in the owner's private forge and mirrored publicly to GitHub and GitLab,
like Socquette and Oxycat. The repository must hold **no reference to the owner's private forge domain, private
registries or any other identifying element of the owner's private infrastructure** **(owner)**.

## 2. Goals

- **List** the existing API accesses (consumer keys) of the OVH account, with their details **(owner)**.
- **Create** a new access for one or several domains, with the minimal rights certbot needs, optionally restricted to
  one or several client IPs / CIDR blocks **(owner)**.
- **Revoke** accesses **(owner)**.
- Look "a bit pretty" **(owner)**: visual direction A, "Trousseau" (§7) **(owner)**.
- Hand over a ready-to-paste certbot `ovh.ini` after creating an access **(Claude's call, accepted)**.

## 3. Non-goals and anti-goals

**Non-goals (v1):**

- Editing an existing access (for example changing its allowed IPs), even though `PUT /me/api/credential/{id}` allows it
  **(Claude's call, accepted)**. Add it when the need shows up.
- Creating OVH _applications_ (AK/AS): the API has no route for it (`/me/api/application` is GET/DELETE only). The user
  creates them once on OVH's "create application" page; TroussOVH links to it.
- OAuth2 service accounts / IAM policies: certbot's plugin is driven by AK/AS/CK, which is what the owner asked for.
- Any other OVH feature (DNS record editing, billing, ...). The name leaves room for it later; v1 does not.

**Anti-goals (failure even if it "works"):**

- Loading anything from a third-party server at runtime (fonts, scripts, CDN, analytics). The only network traffic is to
  the OVH API endpoints, which are the tool's purpose.
- Granting certbot more than it needs (for example `/domain/zone/*` on the whole account).
- Persisting the admin consumer key anywhere that outlives the browser tab (§5.1).
- Any private-infrastructure reference in the repository (§1).

## 4. Constraints (verified during brainstorming)

- **CORS:** `eu.api.ovh.com` answers `Access-Control-Allow-Origin: *` and allows the `X-Ovh-*` headers, including for
  `Origin: null` (a page opened from `file://`). Verified on `/auth/time`, `POST /auth/credential`,
  `GET /me/api/credential`, `GET|PUT|DELETE /me/api/credential/{id}`. `ca.api.ovh.com` and `api.us.ovhcloud.com`
  answer the same way (checked while writing the plan, same day).
- **Signing:** signed calls send `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and
  `X-Ovh-Signature = "$1$" + sha1_hex(AS + "+" + CK + "+" + METHOD + "+" + full_url + "+" + body + "+" + timestamp)`,
  with the timestamp corrected by the clock delta read from `GET /auth/time`. SHA-1 comes from Web Crypto
  (`crypto.subtle`, available on `file://` pages in current browsers): no crypto dependency.
- **Creating a consumer key** is `POST /auth/credential` with only `X-Ovh-Application` (no signature), body
  `{ accessRules, allowedIPs?, redirection? }`. It returns `{ consumerKey, validationUrl, state }`. The user then opens
  `validationUrl`, logs in to OVH and **picks the key's validity there** (the API takes no duration).
- **Credential model** (`GET /me/api/credential/{id}`): `credentialId`, `applicationId`, `status`
  (`pendingValidation|validated|refused|expired`), `creation`, `expiration`, `lastUse`, `rules[] {method, path}`,
  `allowedIPs[]`, `ovhSupport`. `GET /me/api/credential/{id}/application` gives the app's `name`/`applicationKey`.
- **The consumer key value is only known at creation time**: the API never returns it again.
- **certbot rights:** current dns-lexicon (used by `certbot-dns-ovh`) queries `/domain/zone/{domain}/status` directly
  instead of listing all zones, so per-domain rules suffice. Calls it makes: `GET .../status`, `GET .../record` (with
  filters), `GET .../record/{id}`, `POST .../record`, `DELETE .../record/{id}`, `POST .../refresh`. That change shipped
  in dns-lexicon 3.26.0 (2026-11-01); earlier versions, still what most certbot installs ship, call
  `GET /domain/zone/` first, so every access also grants that listing once **(owner: support older lexicon)**.
  Stalwart's ACME client (dns-update crate) first checks the zone with `GET /domain/zone/{domain}`, which OVH's
  `/domain/zone/{domain}/*` does not cover, so every domain also gets that bare zone read **(owner)**. Accesses made
  before that, without it, are still recognized as certbot ones.

## 5. Behavior

### 5.1 Admin session (owner chose option B)

- The user enters the **Application Key and Secret** of the application TroussOVH uses. A checkbox (on by default)
  remembers them in `localStorage` **(owner: option B, confirmed after review)**. A link points to the region's
  "create application" page. Known trade-off, accepted by the owner: Chromium gives every `file://` page one shared
  storage, so another local HTML file could read the remembered AS. An AS alone grants nothing without a validated
  consumer key, and the admin key is never persisted. The user guide states this in one line.
- "Open a session at OVH" requests an **admin consumer key** with these rules **(Claude's call)**:
  - `GET /me/api/credential`, `GET /me/api/credential/*`, `DELETE /me/api/credential/*`
  - `GET /me/api/application/*`
  - `GET /domain/zone` (list the account's zones for the domain picker)
  - `GET /auth/currentCredential` (own id and expiry)
- The page opens `validationUrl` in a new tab and **polls** `GET /auth/currentCredential` (signed with the pending key)
  every few seconds until it succeeds; no reliance on OVH's `redirection` back to a `file://` page **(Claude's call)**.
  A hint tells the user to pick a **short validity** (for example 1 hour) on the OVH page. (The mockup's in-app "session
  duration" selector is dropped: the API cannot set it.)
- The admin key lives in `sessionStorage` only: it survives a reload of the tab, never the tab's closing, and is never
  written to `localStorage` **(Claude's call)**. The header shows the remaining validity when `expiration` is set.
- "Close the session" revokes the admin key (`DELETE /me/api/credential/{ownId}`) and clears it.

### 5.2 List

- `GET /me/api/credential`, then each credential's details (and its application's name) **(owner: list with
  details)**. All the account's credentials are shown, not only certbot ones **(Claude's call, accepted)**.
- Each card ("key tag") is titled by the domains its rules cover when the rules match the certbot pattern (§5.3);
  otherwise "Other rights." It shows status, id, allowed IPs ("all" when empty), last use, expiration.
- "Details" expands: full rules, application name and key, creation / last use / expiration dates (local time).
- The current admin session's own credential is labelled "this session" and cannot be revoked from the list (use
  "Close the session") **(Claude's call, accepted)**.

### 5.3 Create

- Form **(owner + Claude's call, accepted)**:
  - **Domains:** multi-select from the account's DNS zones (`GET /domain/zone`). At least one.
  - **Allowed IPs:** optional, comma/space-separated IPv4/IPv6 addresses or CIDR blocks, validated client-side. Empty =
    no restriction.
  - **Application:** TroussOVH's own (default) or another one, for which the user enters its AK **and** AS (the AS is
    needed to poll validation and to write `ovh.ini`).
  - The exact rules that will be granted are displayed before submitting.
- Rules: `GET /domain/zone/` once (zone listing, see §4), then per domain `D`:
  - `GET /domain/zone/D`
  - `GET /domain/zone/D/*`
  - `POST /domain/zone/D/record`
  - `POST /domain/zone/D/refresh`
  - `DELETE /domain/zone/D/record/*`
- On submit: `POST /auth/credential`, open `validationUrl`, show a prominent reminder to choose **"Unlimited"**
  validity (otherwise certbot stops working when it expires), and poll `GET /auth/currentCredential` with the new key
  until validated (cancel available; a refused/expired key is reported).
- Result: the new credential id, a warning that the consumer key will never be shown again, the `ovh.ini` content
  (`dns_ovh_endpoint`, `dns_ovh_application_key`, `dns_ovh_application_secret`, `dns_ovh_consumer_key`) with **Copy**
  and **Download** buttons, and an example `certbot certonly --dns-ovh ...` command with the selected domains.
- The new access appears in the list.

### 5.4 Revoke

- "Revoke" on a card asks for confirmation (naming the access and its domains, and that it cannot be undone), then
  `DELETE /me/api/credential/{id}`.

### 5.5 Regions

- Region selector: Europe (default), Canada, US **(Claude's call, accepted)**, mapped to their API base URLs and to
  the certbot endpoint names `ovh-eu` / `ovh-ca` / `ovh-us`. Remembered in `localStorage`. Subject to the CORS check in
  §4.

### 5.6 Errors

- OVH error messages (`{ message }`, HTTP status) are shown in the UI, translated where they are known
  (invalid/expired key, call not granted, ...). A 403 on the admin key while a session is open ends the session and
  returns to §5.1.

## 6. Architecture and tooling

- **Stack (owner: option 1):** React + TypeScript + Vite, bundled into **one self-contained HTML file** (JS, CSS and
  fonts inlined, for example `vite-plugin-singlefile` with fonts as base64) **(builder's call on the exact plugin)**.
- **Pure core** (owner's global rule): signature computation, rule generation, rule → domains parsing, IP/CIDR
  validation, `ovh.ini` and certbot command rendering, error mapping, i18n lookups live in a `src/core/`-like module with
  no I/O (no `fetch`, clock, storage or DOM; callers pass the timestamp, etc.). The API client and React components are
  thin wrappers.
- **Tests:** Vitest; coverage gated at 80%, targeting 90% **(owner's global rule)**, on the pure core at least.
- **Security:** a `Content-Security-Policy` meta tag allowing `connect-src` to the OVH API hosts only, and nothing else
  external **(Claude's call)**. Secrets are never logged, AS fields are masked, no secret goes in a URL.
- **Owner's standing rules that apply:** FR/EN/ES with a selector, initial language from the browser; light/dark/auto
  theme with a switcher, defaulting to auto, resolved by an inline script before first paint; self-hosted woff2 fonts
  (`@fontsource/*`); `globalThis` over `window`; oxlint + oxfmt (120 columns); justfile with `lint` (repo-linter,
  global install since this is not a Python project), `test`, `coverage`, `build`; base docs (README, AGENTS.md,
  `docs/architecture.md`, `docs/development.md`, `docs/configuration.md`, `docs/user-guide.md`); generated reports
  under `.reports/`; Conventional Commits with gitmoji; versioning by semantic-release.
- **Rules that do not apply:** custom 404/403 pages and cache headers: the downloaded file has no web server, and the
  GitHub/GitLab Pages copies cannot set headers (they impose their own short `max-age`) nor serve a 403 **(owner)**.
- **CI** (forge workflows) generated by repo-linter, as in Socquette, with nothing that names private infrastructure.
- **Distribution (owner):** the public mirrors only carry branches and tags, so a custom CI job, run on the forge
  after semantic-release has cut a release, attaches the built file to the matching **GitHub and GitLab releases** of
  the public mirrors (GitHub and GitLab tokens as CI secrets, never in the repository). It may also attach it to the
  forge's own release. The published file is always named `troussovh.html`, **without a version**, so that browsers
  that key `file://` storage by path (Firefox) find the remembered AK/AS again after an upgrade saved over the old one.
  Each release is also published on **GitHub Pages and GitLab Pages** by a workflow of each mirror
  (`.github/workflows/pages.yaml`, `.gitlab-ci.yml`) **(owner, accepted trade-off: a hosted page that users type
  secrets into)**. Not chosen: committing the built file (pollutes history).
- **License:** EUPL-1.2, like Socquette **(Claude's call)**.
- **AGENTS.md** states the public-project rule (no private domains or private dependencies anywhere), like Socquette's.

## 7. Look (owner: direction A, "Trousseau")

- Each access is a **key tag** with its ring; warm paper and brass tones; serif display face for titles, sans-serif
  for body text. The "New access" tile sits at the end of the grid as a dashed tag.
- A dark variant of the same palette (for example dark leather and brass) for dark mode **(builder's call on exact colors)**.
- Mockups (list in the three styles, and the session + create flow): `.superpowers/brainstorm/` in this repository.

## 8. Approaches considered

| Option                               | Trade-off                                                                                          | Outcome            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------ |
| React + TS + Vite, single-file build | Owner's usual PWA stack, readable components; ~200 KB file, irrelevant locally                     | **Chosen (owner)** |
| TypeScript without framework + Vite  | Tiny file, no runtime deps; hand-rolled rendering, i18n and async states                           | Rejected           |
| Preact                               | React-compatible at 4 KB; departs from the owner's stack for a size gain that does not matter here | Rejected           |
| Hand-written HTML, no build          | Incompatible with lint/typing/coverage tooling                                                     | Rejected           |

Admin-key storage: A (nothing stored) / **B (AK/AS remembered, admin CK per session—chosen by owner)** / C (all
stored, encrypted with a passphrase).

## 9. Left to the builder

- Exact single-file plugin, font choice within `@fontsource`, component breakdown, state management (plain React state
  is expected to suffice), polling interval and timeout, concurrency of the per-credential detail fetches.
- Confirming the certbot rule set with a real `certbot certonly --dns-ovh` run (owner's machine) before release, and
  documenting the minimum `dns-lexicon` version.
