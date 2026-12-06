import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Next.js 16 dropped `next lint`; `npm run lint` runs ESLint directly with Next's own rules.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // These rules come from the React Compiler, which this app does not use. Code they flag works as written,
    // so they warn, not fail: fix what they find as the code is touched.
    rules: {
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
    },
  },
  {
    // Playwright fixtures call their callback `use`, which is not React's hook.
    files: ["e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // Tests hand partial objects to mocks.
    files: ["**/*.test.ts", "**/*.test.tsx"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "test-results/**",
    "playwright-report/**",
    "backups/**",
  ]),
]);

export default eslintConfig;
