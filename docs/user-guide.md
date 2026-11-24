# User guide

## What you need

- An OVH account whose DNS zones are hosted at OVH.
- A recent browser. TroussOVH is a single HTML file: open it from disk, nothing to install.
- On the certbot host: `certbot` with the `certbot-dns-ovh` plugin and **`dns-lexicon` 3.26.0 or later**. Earlier
  versions list every zone of the account first, which the minimal rights below do not allow.

## 1. Create an OVH application (once)

TroussOVH, and the certbot accesses it creates, sign their API calls with an OVH _application_: an Application Key
(AK) and an Application Secret (AS). The OVH API cannot create one, so create it on OVH's page, linked from the first
screen (Europe: <https://eu.api.ovh.com/createApp/>, Canada: <https://ca.api.ovh.com/createApp/>, US:
<https://api.us.ovhcloud.com/createApp/>). Pick the region in the header first.

## 2. Open an admin session

Enter the AK and AS, then **Open a session at OVH**. TroussOVH asks OVH for an _admin_ consumer key and opens OVH's
validation page: log in there and validate. Pick a **short validity** (1 hour is plenty). The page detects the
validation on its own.

The admin key can only list, read and revoke API credentials, list, read and delete applications, and list your DNS
zones:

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

It lives in the tab's session storage: it survives a reload, never the closing of the tab. **Close the session**
revokes it at once.

## 3. Create a certbot access

Click **New access**, then:

- **Domains**: pick one or several of your DNS zones.
- **Restrict to IPs** (optional): addresses or CIDR blocks of the certbot hosts (e.g. `203.0.113.10, 2001:db8::/32`).
  OVH then rejects calls from anywhere else.
- **Application**: TroussOVH's own, or another application (enter its AK and AS) if you want the certbot hosts to hold
  a different secret.

The rights granted, per domain, are exactly what certbot's DNS-01 challenge needs:

```text
GET    /domain/zone/example.com/*
POST   /domain/zone/example.com/record
POST   /domain/zone/example.com/refresh
DELETE /domain/zone/example.com/record/*
```

Then validate the new key on the OVH page. **Pick the "Unlimited" validity**: otherwise certbot stops working when the
key expires.

The last screen shows the `ovh.ini` content. **Copy it now: the consumer key is never shown again.** Put it on the
certbot host, readable by root only:

```sh
install -m 600 /dev/null /etc/letsencrypt/ovh.ini   # then paste the content into it
certbot certonly --dns-ovh --dns-ovh-credentials /etc/letsencrypt/ovh.ini -d example.com -d '*.example.com'
```

## 4. Review and revoke

The list shows every API access of the account, certbot ones titled by their domains, the others as "Other rights".
**Details** shows the exact rights, the application and the dates. **Revoke** cuts an access at once, for every host
using it; this cannot be undone. The current admin session is labelled "this session" and is closed from the header.

## Security notes

- The Application Secret alone grants nothing: every call also needs a validated consumer key.
- "Remember them in this browser" keeps the AK and AS in the browser's local storage. In Chromium-based browsers,
  every HTML file opened from disk shares the same storage, so another local HTML file could read them. Uncheck the
  box if that matters to you.
- Firefox keeps a separate storage per file path: keep the same file name and folder when you replace
  `troussovh.html` with a newer version, and the remembered keys stay available.
- The page only talks to the OVH API (enforced by its Content-Security-Policy) and loads nothing else.
