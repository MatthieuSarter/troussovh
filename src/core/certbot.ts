/** What a new access hands over to certbot: its credentials file and an example command. */

export interface OvhIniParams {
  endpoint: string;
  applicationKey: string;
  applicationSecret: string;
  consumerKey: string;
}

const DEFAULT_CREDENTIALS_PATH = "/etc/letsencrypt/ovh.ini";

/** Content of the `ovh.ini` file read by certbot's dns-ovh plugin. */
export function renderOvhIni(params: OvhIniParams): string {
  return [
    `dns_ovh_endpoint = ${params.endpoint}`,
    `dns_ovh_application_key = ${params.applicationKey}`,
    `dns_ovh_application_secret = ${params.applicationSecret}`,
    `dns_ovh_consumer_key = ${params.consumerKey}`,
    "",
  ].join("\n");
}

/** Example certbot command requesting a certificate for each domain and its wildcard. */
export function renderCertbotCommand(
  domains: readonly string[],
  credentialsPath: string = DEFAULT_CREDENTIALS_PATH,
): string {
  return [
    "certbot certonly --dns-ovh",
    `  --dns-ovh-credentials ${credentialsPath}`,
    ...domains.map((domain) => `  -d ${domain} -d '*.${domain}'`),
  ].join(" \\\n");
}
