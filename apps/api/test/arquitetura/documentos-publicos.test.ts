/**
 * FFN-15-CA-09 — licença, marca e README do repositório público (B-041.4, FFN-ADR-017).
 * Roda também no repositório público: só lê arquivos que existem lá.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const raiz = join(__dirname, "../../../..");
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf-8");

const DOCUMENTOS = ["README.md", "SECURITY.md", "CONTRIBUTING.md", ".github/PULL_REQUEST_TEMPLATE.md", "THIRD-PARTY-NOTICES.md"];
// Material que só existe no repositório de gestão (FFN-ADR-017).
const GESTAO = /specs\/|agil\/|\.claude\/|CLAUDE\.md|AGENTS\.md|check-specs/;

describe("FFN-15-CA-09 — documentos públicos", () => {
  it("a licença é a PolyForm Noncommercial 1.0.0", () => {
    const licenca = ler("LICENSE");
    expect(licenca).toContain("PolyForm Noncommercial License 1.0.0");
    expect(licenca).toMatch(/^Required Notice: Copyright/m);
    expect((JSON.parse(ler("package.json")) as { license: string }).license).toBe("SEE LICENSE IN LICENSE");
  });

  it.each(DOCUMENTOS)("%s não cita material de gestão nem dado real", (arquivo) => {
    const texto = ler(arquivo);
    expect(texto).not.toMatch(GESTAO);
    expect(texto).not.toMatch(/SEU-USUARIO|@(gmail|hotmail|outlook)\./i);
  });

  it("os logos e ícones de assets/ ficam fora da licença do código, com a marca reservada", () => {
    const t = ler("THIRD-PARTY-NOTICES.md");
    expect(t).toMatch(/assets\//);
    expect(t).toMatch(/marca[^.]*reservad|reservad[^.]*marca/i);
  });

  it("o README informa a licença e o SECURITY indica o relato privado", () => {
    expect(ler("README.md")).toMatch(/PolyForm Noncommercial/);
    expect(ler("SECURITY.md")).toMatch(/relato privado|private vulnerability|Security advisories/i);
  });

  it("o CODEOWNERS tem dono real e não cita arquivos que não existem no público", () => {
    const co = ler(".github/CODEOWNERS");
    expect(co).not.toMatch(/SEU-USUARIO|DÚVIDA/);
    expect(co).not.toMatch(/wrangler\.toml|specs\//);
    expect(co).toMatch(/^\* @\S+/m);
  });

  it("o cabeçalho do CHANGELOG não cita gestão nem repositório antigo (o release-please escreve o resto)", () => {
    const cabecalho = ler("CHANGELOG.md").split(/^## /m)[0] ?? "";
    expect(cabecalho).not.toMatch(GESTAO);
    expect(cabecalho).not.toMatch(/github\.com\//);
  });

  it("a licença identifica o titular pelo login público e a reserva da marca está no README", () => {
    expect(ler("LICENSE")).toMatch(/^Required Notice: Copyright \(c\) 2026 \S+$/m);
    expect(ler("README.md")).toMatch(/marca/i);
  });

  it("THIRD-PARTY-NOTICES cita as licenças MIT e OFL-1.1 das dependências distribuídas", () => {
    const t = ler("THIRD-PARTY-NOTICES.md");
    expect(t).toMatch(/MIT/);
    expect(t).toMatch(/OFL-1\.1|SIL Open Font License/);
  });

  it("o código e os arquivos de apoio não citam material de gestão (FFN-ADR-017)", () => {
    const IGNORADAS = new Set(["node_modules", "dist", "dist-test", "dist-tipos", ".wrangler"]);
    // Exportação e varredura só existem no repositório de gestão; os dois últimos citam os
    // nomes proibidos justamente para provar a ausência deles.
    const SO_GESTAO = new Set([
      "exportar-publico.test.ts",
      "varrer-publico.test.ts",
      "documentos-publicos.test.ts",
      "pipeline-ci.test.ts",
    ]);
    const REFERENCIA = /specs\/|CLAUDE\.md|AGENTS\.md|check-specs|-tasks\.md|-plan\.md/;
    const arquivos: string[] = [];
    const andar = (rel: string) => {
      for (const nome of readdirSync(join(raiz, rel))) {
        if (IGNORADAS.has(nome)) continue;
        const caminho = `${rel}/${nome}`;
        if (statSync(join(raiz, caminho)).isDirectory()) andar(caminho);
        else if (/\.(ts|tsx|cjs|md|yml)$/.test(nome) && !SO_GESTAO.has(nome)) arquivos.push(caminho);
      }
    };
    for (const pasta of ["apps", "e2e", ".github"]) andar(pasta);
    arquivos.push(".dependency-cruiser.cjs", "playwright.config.ts", "assets/README.md", "scripts/gerar-wrangler-toml.ts", "scripts/seed.ts", "scripts/restaurar-backup.ts");

    const achados = arquivos
      .filter((f) => existsSync(join(raiz, f)))
      // A migration é imutável (o D1 a identifica pelo nome e o conteúdo vai byte a byte).
      .filter((f) => !f.startsWith("migrations/"))
      .filter((f) => REFERENCIA.test(ler(f)));
    expect(achados).toEqual([]);
  });
});
