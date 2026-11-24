import { expect, test } from "vitest";

import { formatSignature, signaturePayload } from "./signature";

test("signaturePayload joins the signed fields with +", () => {
  const payload = signaturePayload({
    appSecret: "secret",
    consumerKey: "consumer",
    method: "GET",
    url: "https://eu.api.ovh.com/1.0/auth/currentCredential",
    body: "",
    timestamp: 1_700_000_000,
  });
  expect(payload).toBe("secret+consumer+GET+https://eu.api.ovh.com/1.0/auth/currentCredential++1700000000");
});

test("formatSignature prefixes the version", () => {
  expect(formatSignature("d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01")).toBe(
    "$1$d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01",
  );
});
