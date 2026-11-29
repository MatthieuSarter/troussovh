# Development

## Requirements

Node.js (current LTS) and npm, [just](https://just.systems), and repo-linter installed globally (`just lint` uses it).

## Recipes

| Command             | What it does                                                                        |
| ------------------- | ----------------------------------------------------------------------------------- |
| `just node-install` | Install the dependencies from the lock file                                         |
| `just dev`          | Vite dev server with hot reload (no Content-Security-Policy in dev)                 |
| `just build`        | Type-check and build `dist/troussovh.html`                                          |
| `just test`         | Vitest with coverage; fails under 80% on `src/core`, `src/api` and `src/storage.ts` |
| `just lint`         | repo-linter, oxlint, oxfmt check and type check                                     |

Reports (coverage, JUnit) go to `.reports/`.

To try the built page, open `dist/troussovh.html` from disk, or serve it with `npx vite preview` and open
`http://localhost:4173/troussovh.html`.

## Tests

Unit tests sit next to the code (`*.test.ts(x)`). API and UI tests use `src/test-utils/fake-fetch.ts`, a scripted
`fetch` that records requests and answers from a route table, so nothing calls the real OVH API.

## Releases

Versions and the changelog come from python-semantic-release, driven by Conventional Commits. On `main`, the CI
(`.forgejo/workflows/release.yaml`) lints and tests, scans with SonarQube, cuts a release, mirrors the repository and
its releases to GitHub and GitLab, then builds `troussovh.html` and attaches it to the Forgejo, GitHub and GitLab releases.
On the mirrors, each release also publishes the page on Pages: `.github/workflows/pages.yaml` (GitHub, on release
published; needs Settings > Pages > Source "GitHub Actions") and `.gitlab-ci.yml` (GitLab, on the `v*` tag push).
