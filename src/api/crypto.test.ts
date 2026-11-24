import { expect, test } from "vitest";

import { sha1Hex } from "./crypto";

test("sha1Hex returns the lowercase hex SHA-1 of a UTF-8 string", async () => {
  expect(await sha1Hex("secret+consumer+GET+https://eu.api.ovh.com/1.0/auth/currentCredential++1700000000")).toBe(
    "d796960b6b9bb94aa09ba926cd6e4a99aa1e8b01",
  );
});
