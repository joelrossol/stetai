import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "prototype/**", "extension/**", "native/dist/**", "next-env.d.ts"]),
  // Pictures come from your own uploads and from saved pages on any site, so next/image's allowlist doesn't fit.
  { rules: { "@next/next/no-img-element": "off" } },
]);
