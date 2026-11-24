# Configuration

TroussOVH has no configuration file: everything is chosen in the page. Its browser storage keys:

| Key                  | Storage                                          | Content                                                              |
| -------------------- | ------------------------------------------------ | -------------------------------------------------------------------- |
| `troussovh:app`      | local (or session, when "remember" is unchecked) | Application Key and Secret                                           |
| `troussovh:admin-ck` | session only                                     | Admin consumer key of the open session                               |
| `troussovh:region`   | local                                            | API region: `eu`, `ca` or `us`                                       |
| `troussovh:lang`     | local                                            | UI language: `en`, `fr` or `es` (detected from the browser at first) |
| `troussovh:theme`    | local                                            | `light` or `dark`; absent means auto (follows the system)            |

Clearing the site data of the page (or of `file://` pages) resets all of it.

## Regions

| Region        | API                               | certbot `dns_ovh_endpoint` |
| ------------- | --------------------------------- | -------------------------- |
| Europe        | `https://eu.api.ovh.com/1.0`      | `ovh-eu`                   |
| Canada        | `https://ca.api.ovh.com/1.0`      | `ovh-ca`                   |
| United States | `https://api.us.ovhcloud.com/1.0` | `ovh-us`                   |
