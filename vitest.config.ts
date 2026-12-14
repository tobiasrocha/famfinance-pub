import { defineConfig } from "vitest/config";

export default defineConfig({
  // Mesmo efeito da regra `Text` do wrangler.toml.
  plugins: [
    {
      name: "markdown-como-texto",
      transform: (codigo, id) =>
        id.endsWith(".md")
          ? { code: `export default ${JSON.stringify(codigo)}`, map: null }
          : undefined,
    },
  ],
  test: {
    include: ["apps/**/test/**/*.test.ts", "packages/**/test/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "**/.wrangler/**"],
    environment: "node",
    // Os logs de requisição só aparecem quando o teste falha.
    silent: "passed-only",
    // FFN-08: cobertura mínima de 90% nas regras de negócio.
    coverage: {
      include: [
        "apps/api/src/**/{domain,application}/**/*.ts",
        "apps/api/src/_plataforma/{auth,auditoria}/{bootstrap,decorator}.ts",
        "packages/core/src/**/*.ts",
      ],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
