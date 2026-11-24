import { describe, expect, test } from "vitest";

import { REGIONS } from "../core/regions";
import { OvhApiError, OvhClient } from "./client";
import { fakeFetch, type FakeAnswer } from "../test-utils/fake-fetch";
import { ValidationError, waitForNewCredential, waitForValidation } from "./poll";

const API = REGIONS.eu.apiBase;
const pending: FakeAnswer = { status: 403, json: { message: "This credential is not valid" } };

function credential(status: string) {
  return {
    json: {
      credentialId: 42,
      applicationId: 10,
      status,
      creation: "2026-09-03T10:00:00+02:00",
      expiration: null,
      lastUse: null,
      rules: [],
      allowedIPs: null,
      ovhSupport: false,
    },
  };
}

function clientAnswering(answers: FakeAnswer[]) {
  const fake = fakeFetch(API, { "GET /auth/time": { json: 0 }, "GET /auth/currentCredential": answers });
  return new OvhClient({
    region: REGIONS.eu,
    applicationKey: "AK",
    applicationSecret: "S",
    consumerKey: "CK",
    fetchFn: fake.fetchFn,
    nowSeconds: () => 0,
  });
}

/** A sleep that resolves at once but advances a fake clock, so timeouts are reached without waiting. */
function fakeClock() {
  let now = 0;
  return { now: () => now, sleep: async (ms: number) => void (now += ms) };
}

describe("waitForValidation", () => {
  test("resolves once the key is validated", async () => {
    const clock = fakeClock();
    const result = await waitForValidation(clientAnswering([pending, pending, credential("validated")]), clock);
    expect(result.credentialId).toBe(42);
    expect(clock.now()).toBe(6000);
  });

  test.each(["refused", "expired"] as const)("stops when the key is %s", async (status) => {
    const error = await waitForValidation(clientAnswering([pending, credential(status)]), fakeClock()).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toMatchObject({ reason: status });
  });

  test("gives up after the timeout", async () => {
    const clock = fakeClock();
    await expect(
      waitForValidation(clientAnswering([pending]), { ...clock, intervalMs: 1000, timeoutMs: 5000 }),
    ).rejects.toMatchObject({ reason: "timeout" });
    expect(clock.now()).toBe(5000);
  });

  test("stops when cancelled", async () => {
    const controller = new AbortController();
    const clock = fakeClock();
    const sleep = async (ms: number) => {
      await clock.sleep(ms);
      controller.abort();
    };
    await expect(
      waitForValidation(clientAnswering([pending]), { ...clock, sleep, signal: controller.signal }),
    ).rejects.toMatchObject({ reason: "cancelled" });
  });

  test("keeps waiting through network failures and server errors", async () => {
    const result = await waitForValidation(
      clientAnswering([
        { error: new TypeError("Failed to fetch") },
        { status: 503, json: { message: "Service unavailable" } },
        credential("validated"),
      ]),
      fakeClock(),
    );
    expect(result.credentialId).toBe(42);
  });

  test("rethrows client errors", async () => {
    const error = await waitForValidation(
      clientAnswering([{ status: 400, json: { message: "bad request" } }]),
      fakeClock(),
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OvhApiError);
    expect(error).toMatchObject({ status: 400 });
  });
});

test("a validation answered after Cancel does not count", async () => {
  const controller = new AbortController();
  const client = clientAnswering([credential("validated")]);
  const original = client.currentCredential.bind(client);
  client.currentCredential = async () => {
    const result = await original();
    controller.abort();
    return result;
  };
  await expect(waitForValidation(client, { ...fakeClock(), signal: controller.signal })).rejects.toMatchObject({
    reason: "cancelled",
  });
});

describe("waitForNewCredential", () => {
  const rules = [{ method: "GET" as const, path: "/domain/zone/a.fr/*" }];
  function admin(routes: Record<string, FakeAnswer | FakeAnswer[]>) {
    const fake = fakeFetch(API, { "GET /auth/time": { json: 0 }, ...routes });
    return new OvhClient({
      region: REGIONS.eu,
      applicationKey: "AK",
      applicationSecret: "S",
      consumerKey: "adminCK",
      fetchFn: fake.fetchFn,
      nowSeconds: () => 0,
    });
  }
  const matching = (id: number, status: string) => ({
    json: { ...credential(status).json, credentialId: id, rules, allowedIPs: ["203.0.113.10"] },
  });
  const matches = (c: { rules: unknown; allowedIPs: unknown }) =>
    JSON.stringify(c.rules) === JSON.stringify(rules) && JSON.stringify(c.allowedIPs) === '["203.0.113.10"]';

  test("finds the new credential through the admin key once validated", async () => {
    const client = admin({
      "GET /me/api/credential": [{ json: [1] }, { json: [1, 9, 77] }],
      "GET /me/api/credential/9": { json: { ...credential("validated").json, credentialId: 9 } },
      "GET /me/api/credential/77": [matching(77, "pendingValidation"), matching(77, "validated")],
    });
    const found = await waitForNewCredential(client, { knownIds: new Set([1]), matches, ...fakeClock() });
    expect(found.credentialId).toBe(77);
  });

  test("reports a refused credential", async () => {
    const client = admin({
      "GET /me/api/credential": { json: [1, 77] },
      "GET /me/api/credential/77": matching(77, "refused"),
    });
    await expect(
      waitForNewCredential(client, { knownIds: new Set([1]), matches, ...fakeClock() }),
    ).rejects.toMatchObject({ reason: "refused" });
  });

  test("keeps waiting through network failures", async () => {
    const client = admin({
      "GET /me/api/credential": [{ error: new TypeError("Failed to fetch") }, { json: [77] }],
      "GET /me/api/credential/77": matching(77, "validated"),
    });
    const found = await waitForNewCredential(client, { knownIds: new Set(), matches, ...fakeClock() });
    expect(found.credentialId).toBe(77);
  });
});
