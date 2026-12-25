import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-pack/**",
    "dist/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Separate demo site with bundled output.
    "cv-demo/**",
  ]),
]);

export default eslintConfig;
