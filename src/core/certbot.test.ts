import { expect, test } from "vitest";

import { renderCertbotCommand, renderOvhIni } from "./certbot";

test("renderOvhIni writes certbot's dns-ovh credentials file", () => {
  expect(renderOvhIni({ endpoint: "ovh-eu", applicationKey: "AK", applicationSecret: "AS", consumerKey: "CK" })).toBe(
    "dns_ovh_endpoint = ovh-eu\ndns_ovh_application_key = AK\ndns_ovh_application_secret = AS\n" +
      "dns_ovh_consumer_key = CK\n",
  );
});

test("renderCertbotCommand asks for each domain and its wildcard", () => {
  expect(renderCertbotCommand(["example.com"])).toBe(
    "certbot certonly --dns-ovh \\\n  --dns-ovh-credentials /etc/letsencrypt/ovh.ini \\\n" +
      "  -d example.com -d '*.example.com'",
  );
});

test("renderCertbotCommand puts each domain on its own line and honours the credentials path", () => {
  expect(renderCertbotCommand(["a.fr", "b.fr"], "/root/ovh.ini")).toBe(
    "certbot certonly --dns-ovh \\\n  --dns-ovh-credentials /root/ovh.ini \\\n" +
      "  -d a.fr -d '*.a.fr' \\\n  -d b.fr -d '*.b.fr'",
  );
});
