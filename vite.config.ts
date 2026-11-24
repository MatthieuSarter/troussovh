import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";
import { viteSingleFile } from "vite-plugin-singlefile";

import { contentSecurityPolicy } from "./src/core/csp.ts";
import { REGIONS } from "./src/core/regions.ts";

/** Inject the Content-Security-Policy at build time only: the dev server needs its own scripts and websocket. */
function contentSecurityPolicyPlugin(): Plugin {
  return {
    name: "troussovh-csp",
    apply: "build",
    // Written as raw HTML: Vite's tag descriptors escape the policy's quotes into entities.
    transformIndexHtml: (html) =>
      html.replace(
        "<head>",
        `<head>
    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(Object.values(REGIONS))}" />`,
      ),
  };
}

export default defineConfig({
  plugins: [react(), viteSingleFile({ outputFileName: "troussovh.html" }), contentSecurityPolicyPlugin()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    reporters: ["default", ["junit", { outputFile: ".reports/xunit.xml" }]],
    coverage: {
      provider: "v8",
      include: ["src/core/**", "src/api/**", "src/storage.ts"],
      exclude: ["**/*.test.*"],
      reportsDirectory: ".reports/coverage",
      reporter: ["text", "lcov"],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
