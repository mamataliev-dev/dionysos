import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    // The legacy visit counter (src/, test/) is removed in a later phase.
    ignores: [
      "**/dist/**",
      "**/.next/**",
      "**/coverage/**",
      "node_modules/**",
      "graphify-out/**",
      "backups/**",
      "src/**",
      "test/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node } } },
);
