import { describe, expect, test } from "vitest";

import { REGIONS } from "../core/regions";
import { certbotRules } from "../core/rules";
import { formatSignature, signaturePayload } from "../core/signature";
import { OvhApiError, OvhClient } from "./client";
import { sha1Hex } from "./crypto";
import { fakeFetch, type FakeRoutes } from "../test-utils/fake-fetch";

const API = REGIONS.eu.apiBase;
const NOW = 1_700_000_000;

const credential = {
  credentialId: 42,
  applicationId: 10,
  status: "validated",
  creation: "2026-09-03T10:00:00+02:00",
  expiration: null,
  lastUse: null,
  rules: [],
  allowedIPs: null,
  ovhSupport: false,
};

function client(routes: FakeRoutes, nowSeconds = () => NOW) {
  const fake = fakeFetch(API, { "GET /auth/time": { json: NOW }, ...routes });
  const ovh = new OvhClient({
    region: REGIONS.eu,
    applicationKey: "AK",
    applicationSecret: "secret",
    consumerKey: "consumer",
    fetchFn: fake.fetchFn,
    nowSeconds,
  });
  return { ovh, requests: fake.requests };
}

describe("signing", () => {
  test("signs GET requests", async () => {
    const { ovh, requests } = client({ "GET /auth/currentCredential": { json: credential } });
    expect(await ovh.currentCredential()).toEqual(credential);
    const call = requests.find((request) => request.url.endsWith("/auth/currentCredential"));
    expect(call?.headers).toMatchObject({
      "x-ovh-application": "AK",
      "x-ovh-consumer": "consumer",
      "x-ovh-timestamp": "1700000000",
      "x-ovh-signature": "$1$d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01",
    });
  });

  test("uses the server time delta", async () => {
    const { ovh, requests } = client({
      "GET /auth/time": { json: NOW + 300 },
      "GET /me/api/credential": { json: [1] },
    });
    await ovh.listCredentialIds();
    await ovh.listCredentialIds();
    const signed = requests.filter((request) => request.url.endsWith("/me/api/credential"));
    expect(signed.map((request) => request.headers["x-ovh-timestamp"])).toEqual(["1700000300", "1700000300"]);
    expect(requests.filter((request) => request.url.endsWith("/auth/time"))).toHaveLength(1);
  });

  test("signs the exact body sent", async () => {
    const { ovh, requests } = client({ "DELETE /me/api/credential/7": { json: null } });
    await ovh.deleteCredential(7);
    const call = requests.find((request) => request.method === "DELETE");
    const payload = signaturePayload({
      appSecret: "secret",
      consumerKey: "consumer",
      method: "DELETE",
      url: `${API}/me/api/credential/7`,
      body: call?.body ?? "",
      timestamp: NOW,
    });
    expect(call?.headers["x-ovh-signature"]).toBe(formatSignature(await sha1Hex(payload)));
  });
});

describe("clock jumps", () => {
  test("re-reads the server time after the local clock jumps", async () => {
    let wall = NOW;
    let monotonic = 0;
    const fake = fakeFetch(API, {
      "GET /auth/time": [{ json: NOW }, { json: NOW + 1 }],
      "GET /me/api/credential": { json: [] },
    });
    const ovh = new OvhClient({
      region: REGIONS.eu,
      applicationKey: "AK",
      applicationSecret: "secret",
      consumerKey: "consumer",
      fetchFn: fake.fetchFn,
      nowSeconds: () => wall,
      monotonicSeconds: () => monotonic,
    });
    await ovh.listCredentialIds();
    // One second passes, but the OS corrects the wall clock by ten minutes.
    monotonic += 1;
    wall += 601;
    await ovh.listCredentialIds();
    const times = fake.requests.filter((request) => request.url.endsWith("/auth/time"));
    expect(times).toHaveLength(2);
    const signed = fake.requests.filter((request) => request.url.endsWith("/me/api/credential"));
    expect(signed.map((request) => request.headers["x-ovh-timestamp"])).toEqual(["1700000000", "1700000001"]);
  });

  test("keeps the server time while the clock runs normally", async () => {
    let wall = NOW;
    let monotonic = 0;
    const fake = fakeFetch(API, { "GET /auth/time": { json: NOW }, "GET /me/api/credential": { json: [] } });
    const ovh = new OvhClient({
      region: REGIONS.eu,
      applicationKey: "AK",
      applicationSecret: "secret",
      consumerKey: "consumer",
      fetchFn: fake.fetchFn,
      nowSeconds: () => wall,
      monotonicSeconds: () => monotonic,
    });
    await ovh.listCredentialIds();
    monotonic += 120;
    wall += 120;
    await ovh.listCredentialIds();
    expect(fake.requests.filter((request) => request.url.endsWith("/auth/time"))).toHaveLength(1);
  });
});

describe("requestCredential", () => {
  const answer = { consumerKey: "newCK", validationUrl: "https://example.test/validate", state: "pendingValidation" };

  test("sends the rules unsigned, without allowedIPs when none", async () => {
    const { ovh, requests } = client({ "POST /auth/credential": { json: answer } });
    expect(await ovh.requestCredential(certbotRules(["a.fr"]))).toEqual(answer);
    const call = requests.find((request) => request.method === "POST");
    expect(call?.headers["x-ovh-application"]).toBe("AK");
    expect(call?.headers["x-ovh-signature"]).toBeUndefined();
    expect(call?.headers["x-ovh-consumer"]).toBeUndefined();
    expect(call?.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(call?.body ?? "")).toEqual({ accessRules: certbotRules(["a.fr"]) });
    expect(requests.some((request) => request.url.endsWith("/auth/time"))).toBe(false);
  });

  test("sends allowedIPs when given", async () => {
    const { ovh, requests } = client({ "POST /auth/credential": { json: answer } });
    await ovh.requestCredential(certbotRules(["a.fr"]), ["203.0.113.10"]);
    const call = requests.find((request) => request.method === "POST");
    expect(JSON.parse(call?.body ?? "")).toMatchObject({ allowedIPs: ["203.0.113.10"] });
  });
});

describe("reads", () => {
  test("lists credential ids and zones, reads a credential and its application", async () => {
    const application = { applicationId: 10, applicationKey: "AK", name: "app", description: "", status: "active" };
    const { ovh } = client({
      "GET /me/api/credential": { json: [1, 2] },
      "GET /me/api/credential/42": { json: credential },
      "GET /me/api/credential/42/application": { json: application },
      "GET /domain/zone": { json: ["a.fr", "b.fr"] },
    });
    expect(await ovh.listCredentialIds()).toEqual([1, 2]);
    expect(await ovh.getCredential(42)).toEqual(credential);
    expect(await ovh.getCredentialApplication(42)).toEqual(application);
    expect(await ovh.listZones()).toEqual(["a.fr", "b.fr"]);
  });

  test("getCredentialApplication returns null for a deleted application", async () => {
    const { ovh } = client({ "GET /me/api/credential/42/application": { status: 404, json: { message: "gone" } } });
    expect(await ovh.getCredentialApplication(42)).toBeNull();
  });
});

describe("errors", () => {
  test("rejects with the OVH message and its kind", async () => {
    const { ovh } = client({
      "GET /me/api/credential": { status: 403, json: { message: "This call has not been granted" } },
    });
    const error = await ovh.listCredentialIds().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OvhApiError);
    expect(error).toMatchObject({ status: 403, kind: "notGranted", message: "This call has not been granted" });
  });

  test("reports a network failure", async () => {
    const { ovh } = client({ "GET /me/api/credential": { error: new TypeError("Failed to fetch") } });
    await expect(ovh.listCredentialIds()).rejects.toMatchObject({ status: null, kind: "network" });
  });

  test("reports an error answer without a JSON message", async () => {
    const fetchFn = (async () => new Response("<html>bad gateway</html>", { status: 502 })) as typeof fetch;
    const ovh = new OvhClient({ region: REGIONS.eu, applicationKey: "AK", applicationSecret: "S", fetchFn });
    await expect(ovh.requestCredential([])).rejects.toMatchObject({ status: 502, kind: "unknown" });
  });

  test("refuses signed calls without a consumer key", async () => {
    const fake = fakeFetch(API, {});
    const ovh = new OvhClient({ region: REGIONS.eu, applicationKey: "AK", applicationSecret: "S", ...fake });
    await expect(ovh.listZones()).rejects.toThrow("consumer key");
    expect(fake.requests).toHaveLength(0);
  });
});

describe("applications", () => {
  const application = { applicationId: 10, applicationKey: "AK", name: "app", description: "", status: "active" };

  test("lists, reads and deletes applications", async () => {
    const { ovh, requests } = client({
      "GET /me/api/application": { json: [10, 11] },
      "GET /me/api/application/10": { json: application },
      "DELETE /me/api/application/10": { json: null },
    });
    expect(await ovh.listApplicationIds()).toEqual([10, 11]);
    expect(await ovh.getApplication(10)).toEqual(application);
    await ovh.deleteApplication(10);
    expect(requests.at(-1)).toMatchObject({ method: "DELETE", url: `${API}/me/api/application/10` });
  });

  test("lists the credentials of one application, signing the query string", async () => {
    const { ovh, requests } = client({ "GET /me/api/credential?applicationId=7": { json: [1, 2] } });
    expect(await ovh.listCredentialIds(7)).toEqual([1, 2]);
    const call = requests.find((request) => request.url.endsWith("?applicationId=7"));
    const payload = signaturePayload({
      appSecret: "secret",
      consumerKey: "consumer",
      method: "GET",
      url: `${API}/me/api/credential?applicationId=7`,
      body: "",
      timestamp: NOW,
    });
    expect(call?.headers["x-ovh-signature"]).toBe(formatSignature(await sha1Hex(payload)));
  });
});

test("exposes its region and application keys", () => {
  const { ovh } = client({});
  expect(ovh.region).toBe(REGIONS.eu);
  expect(ovh.applicationKey).toBe("AK");
  expect(ovh.applicationSecret).toBe("secret");
});

test("withApplication switches application and drops the consumer key", async () => {
  const { ovh, requests } = client({ "POST /auth/credential": { json: {} } });
  const other = ovh.withApplication("otherAK", "otherAS");
  expect(other.applicationKey).toBe("otherAK");
  expect(other.applicationSecret).toBe("otherAS");
  await expect(other.listZones()).rejects.toThrow("consumer key");
  await other.requestCredential([]);
  expect(requests.at(-1)?.headers["x-ovh-application"]).toBe("otherAK");
});

test("withConsumerKey keeps the rest of the configuration", async () => {
  const { ovh, requests } = client({ "GET /auth/currentCredential": { json: credential } });
  await ovh.withConsumerKey("other").currentCredential();
  const call = requests.find((request) => request.url.endsWith("/auth/currentCredential"));
  expect(call?.headers["x-ovh-consumer"]).toBe("other");
  expect(call?.headers["x-ovh-application"]).toBe("AK");
});
