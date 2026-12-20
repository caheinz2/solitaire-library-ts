// Workspace-wide lint config for core, cli, web and server.
// Type-aware rules need each file to belong to a tsconfig; the per-package
// tsconfig.test.json files are used because they cover both src and test.
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  {
    ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**", "web/public/**"],
  },
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommendedTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ["core", "cli", "web", "server"].map((name) => `${name}/tsconfig.test.json`),
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // AGENTS.md: prefer `type` aliases for domain types.
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      // AGENTS.md: use ReadonlyArray (and the Stack<T> alias) for immutable arrays.
      "@typescript-eslint/array-type": ["error", { default: "array", readonly: "generic" }],
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      // Moves and cursors are discriminated unions: a new variant should fail
      // lint wherever a switch forgets it.
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
      eqeqeq: ["error", "always"],
    },
  },
  {
    // Jest matchers take mocked methods by reference (expect(game.draw)), which
    // unbound-method can't tell apart from a real unbound call.
    files: ["**/test/**/*.ts"],
    rules: { "@typescript-eslint/unbound-method": "off" },
  },
  {
    // Build/tool config files sit outside every tsconfig, so lint them without type info.
    files: ["**/*.js", "**/*.mjs", "**/vite.config.ts"],
    ignores: ["web/src/sw.js"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // The service worker is plain browser JS; vite injects __PRECACHE__ at build time.
    files: ["web/src/sw.js"],
    languageOptions: { globals: { ...globals.serviceworker, __PRECACHE__: "readonly" } },
  },
  // Last, so it switches off every stylistic rule above that would fight Prettier.
  eslintConfigPrettier,
);
