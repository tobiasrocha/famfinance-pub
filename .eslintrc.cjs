/**
 * Config raiz do ESLint (CommonJS: ESLint 8 ainda não lê .eslintrc em ESM).
 * TypeScript estrito; domínio sem frameworks é verificado pelo dependency-cruiser,
 * não aqui — este arquivo cuida só de qualidade/estilo de código.
 */
module.exports = {
  root: true,
  env: {
    es2022: true,
    node: true,
  },
  parser: "@typescript-eslint/parser",
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    project: [
      "./apps/api/tsconfig.json",
      "./apps/api/test/tsconfig.json",
      "./apps/web/tsconfig.json",
      "./apps/web/test/tsconfig.json",
      "./packages/core/tsconfig.json",
      "./scripts/tsconfig.json",
      "./e2e/tsconfig.json",
    ],
  },
  plugins: ["@typescript-eslint"],
  extends: [
    "eslint:recommended",
    "plugin:@typescript-eslint/recommended",
    "plugin:@typescript-eslint/recommended-requiring-type-checking",
    "prettier",
  ],
  rules: {
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    "@typescript-eslint/consistent-type-imports": "error",
  },
  ignorePatterns: [
    "node_modules",
    "dist",
    "dist-test",
    "dist-tipos",
    ".wrangler",
    "coverage",
    "playwright-report",
    "*.cjs",
    "*.config.ts",
    "*.config.js",
  ],
};
