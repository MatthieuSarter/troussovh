import { expect, test } from "vitest";

import en from "./en.json";
import es from "./es.json";
import fr from "./fr.json";

/** Flatten a nested translation object into "a.b.c" → value pairs. */
function flatten(tree: object, prefix = ""): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === "object" && value !== null
        ? Object.entries(flatten(value, `${prefix}${key}.`))
        : [[`${prefix}${key}`, value]],
    ),
  );
}

test.each([
  ["fr", fr],
  ["es", es],
])("%s has exactly the English keys", (_language, translations) => {
  expect(Object.keys(flatten(translations)).toSorted()).toEqual(Object.keys(flatten(en)).toSorted());
});

test.each([
  ["en", en],
  ["fr", fr],
  ["es", es],
])("%s has no empty translation", (_language, translations) => {
  for (const [key, value] of Object.entries(flatten(translations))) {
    expect(typeof value === "string" && value.trim() !== "", key).toBe(true);
  }
});
