# Architecture

TroussOVH is a React + TypeScript single-page app, built by Vite into **one self-contained HTML file**
(`dist/troussovh.html`): `vite-plugin-singlefile` inlines the JavaScript, the CSS and the font. There is no server:
the page calls the OVH API directly. The API allows it (`Access-Control-Allow-Origin: *`, also for the `null` origin
of a page opened from disk).

## Layers

| Folder                                          | Role                                                                                                                                                                                                     | Rules                                                   |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `src/core/`                                     | Pure logic: regions, access rules, IP parsing, signature payload, certbot rendering, error classification, access view model, application keyring (entries, merge with OVH, export/import), CSP          | No I/O, no clock, no storage, no DOM; fully unit-tested |
| `src/api/`                                      | `OvhClient` (signed calls, `fetch` injected), SHA-1 through Web Crypto, validation polling (through the new key, or through the admin key for an IP-restricted one)                                      | Thin; tested with a fake `fetch`                        |
| `src/components/`                               | React screens: header, session screen, access list and tags, revoke dialog, create dialog, copy blocks, application list and tags, add-application and delete-application dialogs, keyring export/import | Thin; behavior tested with Testing Library              |
| `src/storage.ts`, `src/theme.ts`, `src/i18n.ts` | Browser storage, light/dark/auto theme, FR/EN/ES translations                                                                                                                                            |                                                         |

## API calls

Signed calls carry `X-Ovh-Application`, `X-Ovh-Consumer`, `X-Ovh-Timestamp` and
`X-Ovh-Signature = "$1$" + sha1(AS + "+" + CK + "+" + METHOD + "+" + URL + "+" + BODY + "+" + TIMESTAMP)`. The timestamp
uses the OVH server clock (`GET /auth/time`, read once per client), so a skewed local clock does not matter.

New consumer keys come from `POST /auth/credential` (unsigned). The user validates them on OVH's page, opened in a new
tab; the page polls `GET /auth/currentCredential` with the new key (403 while pending) instead of relying on OVH's
redirection, which cannot return to a `file://` page. A key restricted to some client IPs cannot make that call from the browser's
IP, so its validation is watched through the admin key instead: the page waits for a new credential with the requested
rules and IPs to show up validated on the account.

## Security

- A `Content-Security-Policy` meta tag, injected at build time only, allows network calls to the three OVH API hosts
  and nothing else external. Inline scripts and styles are allowed because the bundle is inlined.
- The admin consumer key lives in session storage only.
- The theme is resolved by an inline script in `index.html` before first paint, to avoid a flash of the wrong theme.
