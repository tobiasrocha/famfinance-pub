/**
 * Regras de arquitetura (FFN-ADR-001 — monólito modular, domínio sem frameworks).
 * "O domínio não importa Hono, Drizzle nem APIs da Cloudflare".
 *
 * Teste desta regra: apps/api/test/arquitetura/dependency-cruiser.test.ts (FFN-ADR-001).
 */

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "dominio-sem-frameworks",
      comment:
        "FFN-ADR-001: o domínio (pasta domain/) não pode importar frameworks ou infraestrutura " +
        "(Hono, Drizzle, drivers Cloudflare). Domínio é TypeScript puro.",
      severity: "error",
      from: {
        path: "(^|/)domain/",
      },
      to: {
        path: "node_modules/(hono|drizzle-orm|@cloudflare/workers-types|react|vite)($|/)",
        dependencyTypes: [
          "npm",
          "npm-dev",
          "npm-peer",
          "npm-optional",
          "npm-bundled",
          "npm-no-pkg",
        ],
      },
    },
    {
      name: "dominio-nao-depende-de-camadas-externas",
      comment:
        "FFN-ADR-001: as dependências apontam para dentro — domain/ não " +
        "importa application/, adapters/ nem drivers/ do próprio módulo.",
      severity: "error",
      from: {
        path: "(^|/)domain/",
      },
      to: {
        path: "(^|/)(application|adapters|drivers)/",
      },
    },
    {
      name: "modulos-so-pela-api-publica",
      comment:
        "FFN-02: um módulo só importa outro pelo index.ts dele. _plataforma é a composição e fica fora.",
      severity: "error",
      from: { path: "^apps/api/src/([^_/][^/]*)/" },
      to: {
        path: "^apps/api/src/[^_/][^/]*/",
        pathNot: ["^apps/api/src/$1/", "^apps/api/src/[^/]+/index[.]ts$"],
      },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
    },
    tsConfig: {
      fileName: "tsconfig.base.json",
    },
  },
};
