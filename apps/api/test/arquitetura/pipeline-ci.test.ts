/** FFN-15-CA-08 — o CI público não depende de material de gestão (B-041.5, FFN-ADR-017). */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const raiz = join(__dirname, "../../../..");
const ler = (caminho: string) => readFileSync(join(raiz, caminho), "utf-8").replaceAll("\r\n", "\n");

const ci = ler(".github/workflows/ci.yml");

describe("FFN-15-CA-08 — CI do repositório público", () => {
  it("não roda check-specs nem instala Python", () => {
    expect(ci).not.toMatch(/check-specs|setup-python|python3?\b/);
  });

  it("roda lint, typecheck, depcruise, testes, E2E, Gitleaks e CodeQL", () => {
    for (const passo of ["pnpm lint", "pnpm typecheck", "pnpm depcruise", "pnpm test", "pnpm test:e2e", "gitleaks-action", "codeql-action/analyze"]) {
      expect(ci, passo).toContain(passo);
    }
  });

  it("gera o wrangler.toml de exemplo antes dos testes (a fixture do D1 o lê e ele não é versionado)", () => {
    const gerar = ci.indexOf("node scripts/gerar-wrangler-toml.ts --ficticio");
    const testes = ci.indexOf("pnpm test --coverage");
    expect(gerar).toBeGreaterThan(-1);
    expect(testes).toBeGreaterThan(-1);
    expect(gerar).toBeLessThan(testes);
  });

  it("o CI não recebe secret de produção", () => {
    expect(ci).not.toMatch(/secrets\.(?!GITHUB_TOKEN)/);
  });
});

describe("FFN-15 — versão mínima do Node", () => {
  it("engines.node exige 22.18 ou mais novo (o gerador e o seed rodam .ts direto)", () => {
    const engines = (JSON.parse(ler("package.json")) as { engines: { node: string } }).engines.node;
    expect(engines).toBe(">=22.18");
  });

  it("CI e CD usam Node 22 (resolve para 22.18 ou mais novo)", () => {
    for (const arquivo of [".github/workflows/ci.yml", ".github/workflows/cd.yml"]) {
      const versoes = [...ler(arquivo).matchAll(/node-version: (\S+?)[,\s}]/g)].map((m) => m[1]);
      expect(versoes.length, arquivo).toBeGreaterThan(0);
      for (const v of versoes) expect(v, arquivo).toBe("22");
    }
  });
});
