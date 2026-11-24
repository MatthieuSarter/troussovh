# TroussOVH — application keyring design

Date: 2026-11-24 · Status: approved by the owner

Extends `2026-11-24-troussovh-design.md` (the base spec, still binding where this one is silent). Notation as there:
**(owner)**, **(Claude's call)**, **(builder's call)**.

## 1. Intent

Manage OVH _applications_ (Application Key / Secret pairs) in TroussOVH, not only consumer keys **(owner)**:

- list the applications, from the API and from the browser's local storage;
- delete them: at OVH through the API when possible, otherwise from local storage only;
- add some to local storage by typing their keys, with a link to OVH's "create application" page;
- export / import the locally stored applications as JSON, to back up and restore them **(owner)**.

The local list becomes a real **keyring** that the existing flows use (owner chose option A): the session screen picks
its application from it, and "Another application" in the create dialog picks from it, so a stored secret goes
straight into `ovh.ini`.

## 2. Non-goals

- Creating an application through the API: OVH has no route for it (only `GET /me/api/application`,
  `GET|DELETE /me/api/application/{id}`).
- Editing an application's name or description at OVH (no route).
- Encrypting the export file. It holds the secrets in clear; the UI says so **(Claude's call)**.
- Syncing the keyring between browsers other than by export/import.

## 3. Constraints (verified 2026-11-24)

- `GET /me/api/application` → `number[]` (application ids); `GET /me/api/application/{id}` → `{ applicationId,
  applicationKey, name, description, status }` (`status`: `active | blocked | inactive | trusted`). The API **never
  returns the Application Secret**.
- `DELETE /me/api/application/{id}` deletes the application **and revokes every consumer key it signs** (OVH's own
  description). All three routes answer CORS preflights with `Access-Control-Allow-Origin: *` for `Origin: null`.
- `GET /me/api/credential?applicationId={id}` lists the credential ids of one application (count shown before a
  deletion).
- An application belongs to one region (an EU application does not exist on the CA/US APIs).

## 4. Behavior

### 4.1 Keyring storage

- New local-storage key `troussovh:apps`: a JSON array of entries
  `{ applicationKey: string, applicationSecret: string, label: string, region: "eu" | "ca" | "us" }`, unique by
  `(region, applicationKey)` **(Claude's call: region recorded per entry, set to the region selected when the entry is
  added)**. `label` may be empty.
- **Migration:** on first load, a legacy `troussovh:app` entry (single remembered app) is moved into the keyring with
  the currently selected region and an empty label, and `troussovh:app` is removed.
- The tab-only copy stays as today: `troussovh:app` in **session** storage holds the application the open session
  uses (resume after reload uses it first). An application typed with "remember" unchecked never enters the keyring.
- Corrupted or invalid `troussovh:apps` content is treated as an empty keyring (never crashes).

### 4.2 Session screen

- An **Application** select lists the keyring entries of the selected region (label, else the AK), plus
  "New application…" (selected by default when the keyring has no entry for the region). Choosing "New application…"
  shows AK / AS / label fields and the "remember in this browser" checkbox (checked by default); with it checked, the
  entry is added to the keyring once the session opens.
- A link "Import a keyring (JSON)" lets a new browser restore its keyring before opening a session (§4.5).
- **Light keyring management without a session (owner):** next to the select, a **Forget this application** button
  (shown when a keyring entry is selected; simple confirmation) removes that entry, and an **Export** button sits next
  to Import. This keeps a way to wipe secrets from a browser, or to drop entries no session can be opened with
  (deleted application, other account), without logging in.
- The select's default is this tab's application (session-storage copy) when present, else the first keyring entry of
  the region, else "New application…" **(Claude's call)**.

### 4.3 Applications tab

- Once a session is open, the main view has two tabs: **API accesses (n)** (the existing list) and
  **Applications (n)** **(owner: A)**. Same key-tag look as the accesses.
- Rows are the **merge by Application Key** of `GET /me/api/application` (+ details) and the keyring entries of the
  session's region. Each tag shows the name (OVH) or label (keyring) or AK, the status from OVH, the AK, and one of:
  "At OVH and in the keyring", "At OVH only (no secret stored)", "Keyring only (not found on this account)".
- Actions:
  - **Add the secret** (at OVH only): AS + label fields; adds the entry to the keyring.
  - **Delete at OVH** (any app found at OVH, except the session's own application): a confirmation names the app,
    says that **every consumer key of the application is revoked and every server using them stops working**, gives
    the number of accesses that depend on it (`GET /me/api/credential?applicationId=`), and that it cannot be undone.
    On success the keyring copy is removed too.
  - **Forget** (in the keyring): removes the keyring copy only, after a simple confirmation; disabled for the
    session's own application while the session is open.
- A trailing dashed **Add an application** tag opens a form: AK, AS, label, with a link to the region's
  "create application" page; adds the entry to the keyring (region = session's region). Adding an existing
  `(region, AK)` updates that entry, like an import **(Claude's call)**.
- Both lists (accesses and applications) load as soon as the session opens, so both tab counts are right; the
  accesses list reloads after a "Delete at OVH" **(Claude's call)**.
- **Export / Import** buttons (§4.5).
- If the admin key lacks the new rights (a session opened before this version), the tab shows "This session was
  opened before application management existed: close it and open a new one" instead of an error **(Claude's call)**;
  the keyring part stays usable. Detected as a `notGranted` error on `GET /me/api/application` **(Claude's call)**.

### 4.4 Create dialog

- "Another application" becomes a select: keyring entries of the session's region (except the session's own app, which
  is the "TroussOVH's application" choice), plus "Type keys…", which shows today's AK / AS fields.

### 4.5 Export / import

- **Export** downloads `troussovh-apps.json`:
  `{ "format": "troussovh-apps", "version": 1, "exportedAt": "<ISO 8601 UTC>", "apps": [ <entries as in §4.1> ] }`.
  The button carries a warning that the file contains the Application Secrets in clear.
- **Import** reads a file chosen by the user, validates it entirely (format, version 1, every entry well-formed:
  non-empty AK/AS strings, known region, string label), then **merges** by `(region, applicationKey)`: new entries are
  added, existing ones get the imported secret and label **(Claude's call: the file wins)**. The result says how many
  entries were added and updated. An invalid file changes nothing and the error says why (not JSON, wrong format,
  unsupported version, entry n invalid).
- Available on the Applications tab and on the session screen (both export and import).
- The export covers every region, not only the selected one **(Claude's call)**.

### 4.6 Admin rights

`ADMIN_RULES` becomes:

```text
GET    /me/api/credential
GET    /me/api/credential/*
DELETE /me/api/credential/*
GET    /me/api/application
GET    /me/api/application/*
DELETE /me/api/application/*
GET    /domain/zone
GET    /auth/currentCredential
```

New rules: `GET /me/api/application` and `DELETE /me/api/application/*` (`GET /me/api/application/*` was already
granted and is now used, for the application details).

## 5. Architecture

- **Pure core** (`src/core/keyring.ts`): entry type and validation, merge with imported entries, legacy migration, the
  export document builder and the import parser (returns a typed error), merge of OVH applications with keyring
  entries into application views. No storage, clock or DOM: callers pass the current time for `exportedAt`.
- `src/storage.ts`: load/save of `troussovh:apps` (guarded like the other keys), legacy migration hook.
- `src/api/client.ts`: `listApplicationIds()`, `getApplication(id)`, `deleteApplication(id)`,
  `listCredentialIds(applicationId?)`.
- Components: `ApplicationList` / `ApplicationTag` / `AddApplication` / `DeleteApplicationDialog`, a small tab bar in
  `App`, keyring select in `SessionScreen` and `CreateAccess`, `KeyringTransfer` (export/import buttons).
- Translations FR/EN/ES for every new string; docs (`user-guide.md`, `configuration.md`, `architecture.md`) updated.

## 6. Left to the builder

Component breakdown details, exact copy, ordering of application tags (session's app first, then by name), how the
import file input is styled.
