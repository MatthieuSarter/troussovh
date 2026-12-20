# TroussOVH

> Unofficial project, not affiliated with OVHcloud.

A small, single-file web client for the OVHcloud API that manages the API credentials certbot needs to get
Let's Encrypt certificates for domains hosted at OVH (DNS-01 challenge, `certbot-dns-ovh` plugin).

- **List** the API accesses (consumer keys) of your OVH account, with their rights, allowed IPs and dates.
- **Create** an access for one or several domains with the **minimal rights** certbot needs, optionally restricted to
  some client IPs, and get a ready-to-use `ovh.ini`.
- **Revoke** accesses.
- **Manage applications**: list them (OVH account + a keyring stored in the browser), delete them at OVH, add
  their keys to the keyring, and back the keyring up or restore it as JSON.

It is one standalone HTML file: no server, no installation. The page talks to the OVH API directly from your browser
and loads nothing from anywhere else.

![The API accesses of an OVH account, shown as key tags with their status, allowed IPs and dates](docs/images/api-accesses.png)

## About the name

TroussOVH is a play on the French word _trousseau_, as in _trousseau de clés_ (a key ring), and OVH: the app is the
key ring that holds your OVH API keys.

## 🤖 AI Usage Disclaimer

This project was built entirely via "vibe coding" using **Claude Opus 5.5**.

As an experienced software developer with limited background in TypeScript and React, I relied on AI assistance for
the complete codebase, documentation included, except some paragraphs of this README file.

While the project is functional and tested for its intended use case (that is, my own personal usage), please keep in mind:

- **Code Quality:** Parts of the implementation might not follow idiomatic TypeScript and React patterns.
- **Security & Performance:** The code has not been audited by an experienced security engineer, although it handles
  OVH API secrets. Risks stays limited, but you should be aware of that.
- **Contributions:** PRs, refactoring, and idiomatic improvements are extremely welcome.

For those reasons, use it at your own risk.

## Quick start

1. Download `troussovh.html` from the latest release (GitHub or GitLab) and open it in a browser, or open the copy
   published on [GitHub Pages](https://matthieusarter.github.io/troussovh/) or
   [GitLab Pages](https://matthieusarter.gitlab.io/troussovh/).
2. Create an OVH application once, from the link on the first screen (Europe: <https://eu.api.ovh.com/createApp/>),
   and enter its Application Key and Secret.
3. Open a session: validate the admin key on the OVH page that opens (pick a short validity).
4. Click **New access**, pick your domains, validate the key on the OVH page with an **Unlimited** validity, and copy
   the `ovh.ini` shown at the end.

The [user guide](docs/user-guide.md) explains each step, the rights granted and the security trade-offs.

## Documentation

- [User guide](docs/user-guide.md)
- [Configuration](docs/configuration.md)
- [Architecture](docs/architecture.md)
- [Development](docs/development.md)

## License

[EUPL-1.2](LICENSE)
