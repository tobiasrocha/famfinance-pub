/**
 * FFN-ADR-001 — monólito modular; domínio sem frameworks.
 *
 * "O domínio não importa Hono, Drizzle nem APIs da Cloudflare". Este teste prova que a regra em .dependency-cruiser.cjs
 * bloqueia um import proibido dentro de uma pasta domain/: cria um arquivo de prova que viola
 * a regra, confirma que o dependency-cruiser falha (código de saída != 0), e remove o arquivo
 * de prova em seguida (sempre, mesmo se a asserção falhar), deixando o projeto limpo.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const aquiDir = dirname(fileURLToPath(import.meta.url));
const raizRepo = join(aquiDir, "..", "..", "..", "..");
const configPath = join(raizRepo, ".dependency-cruiser.cjs");
const depcruiseBin = join(
  raizRepo,
  "node_modules",
  "dependency-cruiser",
  "bin",
  "dependency-cruiser.mjs",
);

const domainDir = join(raizRepo, "apps", "api", "src", "administracao", "domain");
const arquivoDeProva = join(domainDir, "_prova-ffn-adr-001-violacao.ts");

function rodarDepcruise(alvo: string): { codigo: number; saida: string } {
  try {
    const saida = execFileSync(
      process.execPath,
      [depcruiseBin, alvo, "--config", configPath, "--output-type", "err"],
      { encoding: "utf8", cwd: raizRepo },
    );
    return { codigo: 0, saida };
  } catch (erro) {
    const e = erro as { status?: number; stdout?: string; stderr?: string };
    return { codigo: e.status ?? 1, saida: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

// Subprocesso: com cobertura ligada passa dos 5 s padrão.
describe(
  "FFN-ADR-001 — dependency-cruiser bloqueia frameworks em domain/",
  { timeout: 60_000 },
  () => {
    afterEach(() => {
      rmSync(arquivoDeProva, { force: true });
    });

    it("falha quando domain/ importa hono (prova da regra, removida ao final)", () => {
      mkdirSync(domainDir, { recursive: true });
      writeFileSync(
        arquivoDeProva,
        ['import { Hono } from "hono";', "", "export const provaDeViolacao = Hono;", ""].join("\n"),
        "utf8",
      );

      const resultado = rodarDepcruise(arquivoDeProva);

      expect(resultado.codigo).not.toBe(0);
      expect(resultado.saida).toContain("dominio-sem-frameworks");
    });

    it("passa quando domain/ não importa frameworks (projeto limpo)", () => {
      const resultado = rodarDepcruise(domainDir);

      expect(resultado.codigo).toBe(0);
    });
  },
);

describe("FFN-02 — módulos conversam só pela API pública", { timeout: 60_000 }, () => {
  const src = join(raizRepo, "apps", "api", "src");
  const prova = join(src, "ajuda", "application", "_prova-ffn-02.ts");

  afterEach(() => {
    rmSync(prova, { force: true });
    rmSync(join(src, "provamodulo"), { recursive: true, force: true });
  });

  it("FFN-02: reprova import do interior de outro módulo", () => {
    writeFileSync(prova, 'export * from "../../administracao/domain/membro";\n', "utf8");

    const resultado = rodarDepcruise(prova);

    expect(resultado.codigo).not.toBe(0);
    expect(resultado.saida).toContain("modulos-so-pela-api-publica");
  });

  it("FFN-02: aceita o index.ts de outro módulo", () => {
    mkdirSync(join(src, "provamodulo"), { recursive: true });
    writeFileSync(join(src, "provamodulo", "index.ts"), "export const publico = 1;\n", "utf8");
    writeFileSync(prova, 'export * from "../../provamodulo/index";\n', "utf8");

    expect(rodarDepcruise(prova).codigo).toBe(0);
  });
});
