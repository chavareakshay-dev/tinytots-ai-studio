// ESLint flat config (ESLint 9) + Next.js rules.
// `eslint-config-next` 15 still ships legacy shareable configs, so they are
// bridged through FlatCompat.
// Docs: https://nextjs.org/docs/app/api-reference/config/eslint
import { FlatCompat } from "@eslint/eslintrc";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: directory });

/** @type {import("eslint").Linter.Config[]} */
const config = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/.npm-cache/**",
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/.playwright-browsers/**",
      "**/prisma/migrations/**",
      "**/next-env.d.ts",
      "**/public/sw.js",
    ],
  },
  {
    settings: { next: { rootDir: path.join(directory, "apps", "web") } },
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "no-console": ["warn", { allow: ["warn", "error", "info"] }],
    },
  },
];

export default config;
