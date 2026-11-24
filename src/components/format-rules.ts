import type { AccessRule } from "../core/types";

/** Rules as aligned "METHOD path" lines, the way they are shown in a `<pre>`. */
export function formatRules(rules: readonly AccessRule[]): string {
  return rules.map((rule) => `${rule.method.padEnd(6)} ${rule.path}`).join("\n");
}
