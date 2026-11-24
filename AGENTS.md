# AGENTS.md

- Design spec: `docs/superpowers/specs/2026-11-24-troussovh-design.md`; implementation plan:
  `docs/superpowers/plans/2026-11-24-troussovh.md`. Read both before changing behavior.
- Public project: no dependency on private infrastructure (private registries, private packages or images), and no
  reference to the owner's private domains anywhere in the repository, this file and `package-lock.json` included.
- `src/core/` holds pure logic only: no `fetch`, storage, clock, DOM or `globalThis` access. `src/api/` and
  `src/components/` stay thin.
- Every user-visible string goes through `src/locales/{en,fr,es}.json`; `src/locales/locales.test.ts` enforces key
  parity.
- The admin consumer key is never written to `localStorage` (session storage only).
- Quality gate: `just lint`, `just test` (runs the coverage gate), `just build`.
