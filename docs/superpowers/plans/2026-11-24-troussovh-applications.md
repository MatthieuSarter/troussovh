# TroussOVH application keyring — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A keyring of OVH applications (local storage + API), used by the session screen and the create dialog, with
an Applications tab (list, add, forget, delete at OVH) and JSON export/import.

**Architecture:** Pure keyring logic in `src/core/keyring.ts`; storage in `src/storage.ts`; four new client methods;
new components for the tab, the keyring select and the transfer buttons. Same layering as the rest of the app.

**Tech Stack:** unchanged (React 19, TypeScript, Vite single-file, Vitest + Testing Library, react-i18next).

**Spec:** `docs/superpowers/specs/2026-11-24-troussovh-applications-design.md` (and the base spec it extends).

## Global Constraints

- Everything in the base plan's Global Constraints still applies (public repo, no external resource, `globalThis`,
  FR/EN/ES parity, 120 columns, coverage gate, Conventional Commits with gitmoji, signed commits).
- Before every commit: SonarQube MCP scan of the changed files (owner's rule; the server does not know the project, so
  no `projectKey`), fix what it reports.
- Keyring key `troussovh:apps` (local storage), entries `{ applicationKey, applicationSecret, label, region }`, unique
  by `(region, applicationKey)`. Legacy `troussovh:app` in **local** storage is migrated then removed; the
  **session**-storage `troussovh:app` copy keeps its current role.
- Export document: `{ "format": "troussovh-apps", "version": 1, "exportedAt": "<ISO UTC>", "apps": [...] }`, file
  `troussovh-apps.json`, every region.
- New admin rules: `GET /me/api/application`, `DELETE /me/api/application/*` (kept: `GET /me/api/application/*`).

## Review Focus

1. **Corrupted or hand-edited `troussovh:apps`** → treated as empty (or invalid entries dropped), never a crash
   (Task 2 `loadKeyring` tests).
2. **Invalid import file** (not JSON, other format, version 2, one bad entry) → nothing changes, the error names the
   cause and the entry number (Task 1 `parseImport` tests, Task 4 UI test).
3. **Deleting at OVH the application the session runs on** → impossible from the UI (Task 5 test).
4. **Legacy migration run twice / on a browser with both keys** → no duplicate, legacy key removed (Task 2 tests).
5. **Keyring entries of another region** → hidden from selects and the tab but kept and exported (Task 1 / Task 4).

---

### Task 1: Pure keyring logic

**Files:** Create `src/core/keyring.ts`, `src/core/keyring.test.ts`.

**Interfaces — Produces:**

- `interface KeyringEntry { applicationKey: string; applicationSecret: string; label: string; region: RegionId }`
- `isKeyringEntry(value: unknown): value is KeyringEntry`
- `upsertEntry(entries: readonly KeyringEntry[], entry: KeyringEntry): KeyringEntry[]` (replaces same region+AK)
- `removeEntry(entries: readonly KeyringEntry[], region: RegionId, applicationKey: string): KeyringEntry[]`
- `entriesForRegion(entries: readonly KeyringEntry[], region: RegionId): KeyringEntry[]`
- `entryName(entry: KeyringEntry): string` (label, else the AK)
- `buildExport(entries: readonly KeyringEntry[], exportedAt: string): string` (pretty JSON, 2 spaces)
- `type ImportError = { kind: "notJson" } | { kind: "format" } | { kind: "version"; version: unknown } |
  { kind: "entry"; index: number }`
- `parseImport(text: string): { ok: true; entries: KeyringEntry[] } | { ok: false; error: ImportError }`
- `mergeImported(entries, imported): { entries: KeyringEntry[]; added: number; updated: number }`
- `interface ApplicationView { applicationKey: string; applicationId: number | null; title: string;
  status: string | null; source: "both" | "ovh" | "keyring"; entry: KeyringEntry | null; isSessionApp: boolean }`
- `applicationViews(ovhApps: readonly Application[], entries: readonly KeyringEntry[], region: RegionId,
  sessionApplicationKey: string): ApplicationView[]` — merge by AK (region's entries only); title = OVH name, else
  label, else AK; session's app first, then by title (locale-insensitive `localeCompare`).

- [ ] **Step 1: failing tests** — upsert replaces same `(region, AK)` and keeps another region's same AK; remove;
      `entriesForRegion`; `entryName`; export round-trip (`parseImport(buildExport(x, t))` → `x`, document has `format`,
      `version: 1`, `exportedAt: t`); `parseImport("{")` → `notJson`; `{"format":"other",...}` → `format`;
      `version: 2` → `{ kind: "version", version: 2 }`; second entry with an empty AS → `{ kind: "entry", index: 1 }`;
      unknown region → entry error; `mergeImported` counts (one new, one updated, untouched others kept);
      `applicationViews` with an app at OVH and in the keyring (`both`), at OVH only (`ovh`, entry null), keyring only
      (`keyring`, id null), another region's entry ignored, session app first.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS, coverage ≥ 90 % on the file.
- [ ] **Step 5: Commit** `feat(core): ✨ add the application keyring logic`.

### Task 2: Keyring storage and migration

**Files:** Modify `src/storage.ts`, `src/storage.test.ts`.

**Interfaces — Consumes:** Task 1. **Produces:** `loadKeyring(storage?: StorageTarget): KeyringEntry[]` (invalid
JSON → `[]`, invalid entries dropped); `saveKeyring(entries: readonly KeyringEntry[], storage?: StorageTarget): void`;
`migrateLegacyApp(region: RegionId, storage?: StorageTarget): void` (local `troussovh:app` → keyring entry with empty
label, then removed; no-op without legacy; no duplicate when the AK is already in the keyring).

- [ ] **Step 1: failing tests** — round-trip; `"{"` → `[]`; `[valid, {"applicationKey":1}]` → `[valid]`; blocked
      storage → `[]` and no throw; migration moves and removes the legacy key; second run no-op; legacy AK already in the
      keyring → no duplicate, legacy removed.
- [ ] **Steps 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(storage): ✨ store the application keyring`.

### Task 3: API client and admin rights

**Files:** Modify `src/api/client.ts`, `src/api/client.test.ts`, `src/core/rules.ts`, `src/core/rules.test.ts`,
`docs/user-guide.md` (admin rights block).

**Produces:** `listApplicationIds(): Promise<number[]>`; `getApplication(id: number): Promise<Application>`;
`deleteApplication(id: number): Promise<void>`; `listCredentialIds(applicationId?: number): Promise<number[]>`
(`?applicationId=` in the signed URL). `ADMIN_RULES` per Global Constraints, order: credential rules, application
rules (`GET /me/api/application`, `GET /me/api/application/*`, `DELETE /me/api/application/*`), `GET /domain/zone`,
`GET /auth/currentCredential`.

- [ ] **Step 1: failing tests** — each method hits the right method/path; the query string is part of the signed URL
      (signature equals `formatSignature(sha1(payload with ?applicationId=7))`); updated `ADMIN_RULES` expectation.
- [ ] **Steps 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(api): ✨ read and delete OVH applications`.

### Task 4: Session screen keyring and transfer

**Files:** Create `src/components/KeyringTransfer.tsx` (+ test); modify `src/components/SessionScreen.tsx` (+ test),
`src/App.tsx` (call `migrateLegacyApp(loadRegion())` once at startup, before reading storage), locales.

**Produces:** `KeyringTransfer` props `{ onImported?: (result: { added: number; updated: number }) => void;
exportable?: boolean }` — Export downloads `troussovh-apps.json` (Blob, deferred revoke, like `CopyBlock`), with the
"contains your secrets" hint; Import uses a hidden `<input type="file" accept="application/json,.json">`, reads the file
text, `parseImport` → `mergeImported` → `saveKeyring`, then shows "n added, m updated" or the translated error.

SessionScreen: Application select (region's entries + "New application…"), default per spec §4.2; fields AK/AS/label
only for "New application…"; "remember" adds the entry (`upsertEntry` + `saveKeyring`) once the session opens; the
session-storage copy is still saved; "Forget this application" (confirm via `globalThis.confirm`) removes the selected
entry; `KeyringTransfer` below the form, re-reading the keyring after an import.

- [ ] **Step 1: failing tests** — select lists only the region's entries and preselects this tab's app; opening with a
      keyring entry sends its AK; "New application…" + remember adds the entry; unchecked does not; Forget removes it;
      Import of a valid file adds entries and shows the counts; invalid file shows the error and leaves the keyring as it
      was; Export creates a Blob whose text parses back to the keyring.
- [ ] **Steps 2–4:** FAIL → implement → PASS (update the existing SessionScreen tests to the select).
- [ ] **Step 5: Commit** `feat(session): ✨ pick the session application from the keyring`.

### Task 5: Applications tab

**Files:** Create `src/components/ApplicationList.tsx`, `ApplicationTag.tsx`, `AddApplication.tsx`,
`DeleteApplicationDialog.tsx`, `ApplicationList.test.tsx`; modify `src/App.tsx` (tab bar: two buttons with
`aria-pressed`, counts from both lists), `src/components/AccessList.tsx` (report its count to `App` through an
`onCount(count: number)` prop), locales, `src/styles.css`.

**Produces:** `ApplicationList` props `{ session: AdminSession; onSessionLost(): void; onDeleted(): void;
onCount(count: number): void }`.

- [ ] **Step 1: failing tests** — tags for `both` / `ovh` / `keyring`; the session's app has no "Delete at OVH" and
      no "Forget"; "Add the secret" on an OVH-only app adds the entry; "Add an application" form adds an entry (and
      updates an existing `(region, AK)`), shows the create-app link; Delete at OVH: dialog shows the dependent access
      count (from `?applicationId=`), confirm sends `DELETE /me/api/application/{id}`, removes the keyring copy, calls
      `onDeleted`; Forget removes the copy only; a `notGranted` 403 on `GET /me/api/application` shows the "reopen a
      session" notice while keyring-only tags still render; an invalid-credential 403 calls `onSessionLost`.
- [ ] **Steps 2–4:** FAIL → implement → PASS. `App`: "Delete at OVH" bumps the accesses `refreshToken`.
- [ ] **Step 5:** visual check through a throwaway demo page (fake API), not committed.
- [ ] **Step 6: Commit** `feat(applications): ✨ manage OVH applications and the keyring`.

### Task 6: Create dialog keyring select

**Files:** Modify `src/components/CreateAccess.tsx` (+ test), locales.

"Another application" radio → a select of the region's keyring entries except the session's app, plus
"Type keys…" (today's AK/AS fields). Submit enabled once an entry is chosen or both typed fields are filled.

- [ ] **Step 1: failing tests** — choosing a keyring entry sends its AK and puts its AS in `ovh.ini`; the session's
      app is not offered; "Type keys…" keeps the existing behavior.
- [ ] **Steps 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(create): ✨ create accesses for keyring applications`.

### Task 7: Documentation

**Files:** `docs/user-guide.md` (keyring, Applications tab, deletion consequences, export/import and its clear-text
warning, light management without a session), `docs/configuration.md` (`troussovh:apps`, legacy key),
`docs/architecture.md` (keyring layer), README feature list.

- [ ] **Step 1:** write; `just lint` → no error.
- [ ] **Step 2: Commit** `docs: 📝 document the application keyring`.
