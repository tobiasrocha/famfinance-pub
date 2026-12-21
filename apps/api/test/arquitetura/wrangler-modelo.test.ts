/**
 * FFN-15 — wrangler.toml.example é a cópia fiel da produção, com marcadores só nos valores
 * sensíveis, e o arquivo real não é versionado.
 * FFN-15-CA-02: nenhum valor real versionado. FFN-15-CA-04: estrutura igual à de produção.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  MARCADORES,
  VALORES_FICTICIOS,
  gerarWranglerToml,
} from "../../../../scripts/gerar-wrangler-toml";

const raiz = join(__dirname, "../../../..");
const ler = (caminho: string) =>
  readFileSync(join(raiz, caminho), "utf-8").replaceAll("\r\n", "\n");

const modelo = ler("wrangler.toml.example");
const semComentarios = modelo
  .split("\n")
  .map((linha) => linha.replace(/\s+#.*$/, "").replace(/^#.*$/, ""))
  .join("\n");

describe("FFN-15-CA-02 — modelo sem valor real", () => {
  it("FFN-15-CA-02: usa exatamente os cinco marcadores e nenhum PREENCHER", () => {
    const usados = [...new Set([...modelo.matchAll(/\$\{(\w+)\}/g)].map((m) => m[1]))];

    expect(usados.sort()).toEqual([...MARCADORES].sort());
    expect(modelo).not.toContain("PREENCHER");
  });

  it("FFN-15-CA-02: em [vars], só ENVIRONMENT e ADMIN_METODO_LOGIN têm valor literal", () => {
    const vars = /\[vars\]\n([\s\S]*?)(?=\n\[)/.exec(semComentarios)?.[1] ?? "";
    const literais = vars
      .split("\n")
      .filter((linha) => linha.includes("=") && !linha.includes("${"))
      .map((linha) => linha.split("=")[0]?.trim());

    expect(literais.sort()).toEqual(["ADMIN_METODO_LOGIN", "ENVIRONMENT"]);
  });

  it("FFN-15-CA-02: as quatro variáveis sensíveis, a rota e o banco são marcadores", () => {
    const vars = /\[vars\]\n([\s\S]*?)(?=\n\[)/.exec(semComentarios)?.[1] ?? "";

    expect(vars).toContain('ADMIN_BOOTSTRAP_EMAIL = "${FFN_ADMIN_BOOTSTRAP_EMAIL}"');
    expect(vars).toContain('ACCESS_AUD = "${FFN_ACCESS_AUD}"');
    expect(vars).toContain('ACCESS_TEAM_DOMAIN = "${FFN_ACCESS_TEAM_DOMAIN}"');
    expect(semComentarios).toContain('pattern = "${FFN_APP_HOST}"');
    expect(semComentarios).toContain('database_id = "${FFN_D1_DATABASE_ID}"');
  });

  it("FFN-15-CA-02: o modelo inteiro, comentários incluídos, não traz e-mail", () => {
    expect(modelo).not.toContain("@");
  });

  it("FFN-15-CA-02: o arquivo gerado com valores fictícios não deixa marcador", () => {
    expect(gerarWranglerToml(modelo, VALORES_FICTICIOS)).not.toContain("${");
  });

  it("FFN-15-CA-02: o wrangler.toml real está no .gitignore", () => {
    expect(ler(".gitignore").split("\n")).toContain("/wrangler.toml");
  });
});

describe("FFN-15-CA-04 — estrutura igual à de produção", () => {
  it("FFN-15-CA-04: um cron diário e um só consumidor de fila, o de importacoes (FFN-ADR-002)", () => {
    expect(semComentarios).toContain('crons = ["0 6 * * *"]');
    expect(semComentarios.match(/\[\[queues\.consumers\]\]/g)).toHaveLength(1);
    const consumidor = /\[\[queues\.consumers\]\]\n([\s\S]*?)(?=\n\[|$)/.exec(semComentarios)?.[1] ?? "";
    expect(consumidor).toContain('queue = "importacoes"');
    expect(consumidor).toContain("max_batch_size = 1");
    expect(consumidor).toContain("max_retries = 3");
    expect(consumidor).toContain('dead_letter_queue = "importacoes-mortas"');
  });

  it("FFN-15-CA-04: o administrador só entra por Google (`exigir`) e a produção é a do modelo", () => {
    expect(semComentarios).toContain('ADMIN_METODO_LOGIN = "exigir"');
    expect(semComentarios).toContain('ENVIRONMENT = "production"');
    expect(semComentarios).toContain("invocation_logs = false");
    expect(semComentarios).toContain("redact_query_string = true");
  });
});
