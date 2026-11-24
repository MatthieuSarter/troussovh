import { describe, expect, test } from "vitest";

import { REGIONS } from "../core/regions";
import { OvhApiError, OvhClient } from "./client";
import { fakeFetch, type FakeAnswer } from "../test-utils/fake-fetch";
import { ValidationError, waitForValidation } from "./poll";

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
