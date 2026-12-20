# Configuration

TroussOVH has no configuration file: everything is chosen in the page. Its browser storage keys:

| Key                  | Storage      | Content                                                                                                                                                 |
| -------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `troussovh:apps`     | local        | The application keyring: Application Key, Secret, label and region of each application                                                                  |
| `troussovh:app`      | session      | Keys of the application the open session uses (in local storage: an earlier version's single remembered application, moved into the keyring at startup) |
| `troussovh:admin-ck` | session only | Admin consumer key of the open session                                                                                                                  |
| `troussovh:region`   | local        | API region: `eu`, `ca` or `us`                                                                                                                          |
| `troussovh:lang`     | local        | UI language: `en`, `fr` or `es` (detected from the browser at first)                                                                                    |
| `troussovh:theme`    | local        | `light` or `dark`; absent means auto (follows the system)                                                                                               |

Clearing the site data of the page (or of `file://` pages) resets all of it.

The keyring export (`troussovh-apps.json`) has this shape:

```text
{ "format": "troussovh-apps", "version": 1, "exportedAt": "<ISO 8601 UTC>",
  "apps": [ { "applicationKey", "applicationSecret", "label", "region" } ] }
```

## Regions

| Region        | API                               | certbot `dns_ovh_endpoint` |
| ------------- | --------------------------------- | -------------------------- |
| Europe        | `https://eu.api.ovh.com/1.0`      | `ovh-eu`                   |
| Canada        | `https://ca.api.ovh.com/1.0`      | `ovh-ca`                   |
| United States | `https://api.us.ovhcloud.com/1.0` | `ovh-us`                   |
