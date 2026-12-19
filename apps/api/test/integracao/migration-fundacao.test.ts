/**
 * FFN-04 — Migration inicial do D1.
 *
 * TDD: antes de `migrations/0001_fundacao.sql` existir, este teste falha (o
 * comando `wrangler d1 migrations apply --local` não encontra a migration e as
 * tabelas não existem). Depois de criar a migration literal de FFN-04, o teste
 * aplica-a num D1 local (via `wrangler d1`, o mesmo mecanismo de
 * `pnpm db:migrate:local`) e confirma que as tabelas/colunas criadas
 * correspondem ao schema tipado em `drizzle/schema.ts` (round-trip: grava uma
 * linha por tabela com os nomes de coluna do Drizzle e lê de volta via SQL).
 *
 * Escopo desta migration (FFN-04): `familias`,
 * `usuarios`, `log_auditoria`, `feature_flags`, `feedback_ajuda` — nada além
 * disso (`solicitacoes_acesso` é T-002; `contas`/`lancamentos`/etc. são 0.2+).
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { getTableColumns } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  familias,
  feedbackAjuda,
  featureFlags,
  logAuditoria,
  metas,
  orcamentos,
  usuarios,
} from "../../drizzle/schema";

const repoRoot = join(__dirname, "../../../..");
const wranglerBin = join(
  repoRoot,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "wrangler.cmd" : "wrangler",
);
let persistTo: string;

function wrangler(comando: string): string {
  return execSync(`"${wranglerBin}" ${comando}`, {
    cwd: repoRoot,
    encoding: "utf-8",
  });
}

function executeSql(sql: string): Array<Record<string, unknown>> {
  const saida = wrangler(
    `d1 execute DB --local --persist-to="${persistTo}" --command="${sql}" --json`,
  );
  const resultado = JSON.parse(saida) as Array<{ results: Array<Record<string, unknown>> }>;
  return resultado[0]?.results ?? [];
}

/** Nomes de coluna SQL (snake_case) declarados no schema Drizzle de uma tabela. */
function colunasSql(tabela: Parameters<typeof getTableColumns>[0]): string[] {
  return Object.values(getTableColumns(tabela)).map((coluna) => coluna.name);
}

describe("FFN-04 — migration 0001_fundacao.sql", () => {
  beforeAll(() => {
    persistTo = mkdtempSync(join(tmpdir(), "ffn-d1-fundacao-"));
    wrangler(`d1 migrations apply DB --local --persist-to="${persistTo}"`);
  }, 120_000);

  afterAll(() => {
    rmSync(persistTo, { recursive: true, force: true });
  }, 90_000);

  it("cria exatamente as tabelas das migrations 0001 a 0013 (FFN-04)", () => {
    const tabelas = executeSql(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations'",
    ).map((linha) => linha.name);

    expect(new Set(tabelas)).toEqual(
      new Set([
        "familias",
        "usuarios",
        "log_auditoria",
        "feature_flags",
        "feedback_ajuda",
        "solicitacoes_acesso",
        "contas",
        "categorias",
        "parcelamentos",
        "recorrencias",
        "lancamentos",
        "transferencias",
        "anexos",
        "ajustes_saldo",
        "orcamentos",
        "metas",
        "importacoes",
        "transacoes_importadas",
      ]),
    );
  }, 90_000);

  it("familias: colunas do schema Drizzle existem na tabela criada e aceitam round-trip", () => {
    const colunasEsperadas = colunasSql(familias);
    executeSql(
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam_01','Família Exemplo','2026-12-07T00:00:00.000Z')",
    );

    const [linha] = executeSql("SELECT * FROM familias WHERE id='fam_01'");
    expect(linha).toBeDefined();
    expect(Object.keys(linha as object).sort()).toEqual(colunasEsperadas.sort());
    expect(linha).toMatchObject({ id: "fam_01", nome: "Família Exemplo" });
  }, 90_000);

  it("familias: meta de poupança nasce nula e só aceita de 1 a 100 (FFN-T06-CA-14)", () => {
    const definir = (valor: number) =>
      executeSql(`UPDATE familias SET meta_poupanca_percentual=${valor} WHERE id='fam_01'`);
    const ler = () => executeSql("SELECT meta_poupanca_percentual AS p FROM familias WHERE id='fam_01'");

    expect(ler()).toEqual([{ p: null }]);
    for (const valor of [1, 100]) {
      definir(valor);
      expect(ler()).toEqual([{ p: valor }]);
    }
    expect(() => definir(0)).toThrow();
    expect(() => definir(101)).toThrow();
  }, 90_000);

  it("usuarios: aceita papel válido e rejeita papel fora do CHECK (FFN-04)", () => {
    const colunasEsperadas = colunasSql(usuarios);
    executeSql(
      "INSERT INTO usuarios (id, familia_id, nome, email, papel, ativo, criado_em) VALUES ('usr_01','fam_01','Admin','admin@example.com','administrador',1,'2026-12-07T00:00:00.000Z')",
    );

    const [linha] = executeSql("SELECT * FROM usuarios WHERE id='usr_01'");
    expect(Object.keys(linha as object).sort()).toEqual(colunasEsperadas.sort());
    expect(linha).toMatchObject({ papel: "administrador", email: "admin@example.com" });

    expect(() =>
      executeSql(
        "INSERT INTO usuarios (id, familia_id, nome, email, papel, ativo, criado_em) VALUES ('usr_02','fam_01','X','x@example.com','root',1,'2026-12-07T00:00:00.000Z')",
      ),
    ).toThrow();
  }, 90_000);

  it("log_auditoria: grava antes/depois vinculados a usuarios (FFN-RF-029)", () => {
    const colunasEsperadas = colunasSql(logAuditoria);
    executeSql(
      "INSERT INTO log_auditoria (id, familia_id, usuario_id, entidade, entidade_id, acao, antes_json, depois_json, em) VALUES ('aud_01','fam_01','usr_01','usuarios','usr_01','criar',NULL,'{''papel'':''administrador''}','2026-12-07T00:00:00.000Z')",
    );

    const [linha] = executeSql("SELECT * FROM log_auditoria WHERE id='aud_01'");
    expect(Object.keys(linha as object).sort()).toEqual(colunasEsperadas.sort());
    expect(linha).toMatchObject({ depois_json: "{'papel':'administrador'}" });
  }, 90_000);

  it("feature_flags: chave composta (familia_id, chave) do schema Drizzle (FFN-RF-030)", () => {
    const colunasEsperadas = colunasSql(featureFlags);
    executeSql(
      "INSERT INTO feature_flags (familia_id, chave, ligada, atualizada_em) VALUES ('fam_01','help_center_enabled',1,'2026-12-07T00:00:00.000Z')",
    );

    const [linha] = executeSql(
      "SELECT * FROM feature_flags WHERE familia_id='fam_01' AND chave='help_center_enabled'",
    );
    expect(Object.keys(linha as object).sort()).toEqual(colunasEsperadas.sort());
    expect(linha).toMatchObject({ ligada: 1 });
  }, 90_000);

  it("feedback_ajuda: aceita feedback sem usuario identificado (FFN-RF-031)", () => {
    const colunasEsperadas = colunasSql(feedbackAjuda);
    executeSql(
      "INSERT INTO feedback_ajuda (id, familia_id, artigo_slug, papel, ajudou, comentario, em) VALUES ('fbk_01','fam_01','primeiros-passos','adulto',1,NULL,'2026-12-07T00:00:00.000Z')",
    );

    const [linha] = executeSql("SELECT * FROM feedback_ajuda WHERE id='fbk_01'");
    expect(Object.keys(linha as object).sort()).toEqual(colunasEsperadas.sort());
    expect(linha).toMatchObject({ artigo_slug: "primeiros-passos", ajudou: 1 });
  }, 90_000);

  it("orcamentos: round-trip, limite negativo e mês repetido da categoria são recusados (FFN-T06-CA-07)", () => {
    const colunasEsperadas = colunasSql(orcamentos);
    executeSql(
      "INSERT INTO categorias (id, familia_id, nome, tipo) VALUES ('cat_01','fam_01','Mercado','despesa')",
    );
    executeSql(
      "INSERT INTO orcamentos (id, familia_id, categoria_id, mes, limite_centavos) VALUES ('orc_01','fam_01','cat_01','2026-12',150000)",
    );

    const [linha] = executeSql("SELECT * FROM orcamentos WHERE id='orc_01'");
    expect(Object.keys(linha as object).sort()).toEqual(colunasEsperadas.sort());
    expect(linha).toMatchObject({
      categoria_id: "cat_01",
      mes: "2026-12",
      limite_centavos: 150000,
    });
    expect(() =>
      executeSql("INSERT INTO orcamentos VALUES ('orc_02','fam_01','cat_01','2026-12',1)"),
    ).toThrow();
    expect(() =>
      executeSql("INSERT INTO orcamentos VALUES ('orc_03','fam_01','cat_01','2027-01',-1)"),
    ).toThrow();
  }, 90_000);

  it("metas: round-trip e valor alvo não positivo recusado (FFN-T06-CA-03)", () => {
    const colunasEsperadas = colunasSql(metas);
    executeSql(
      "INSERT INTO contas (id, familia_id, nome, tipo, saldo_inicial_centavos, criado_em) VALUES ('cof_01','fam_01','Cofrinho','cofrinho',0,'2026-12-07')",
    );
    executeSql(
      "INSERT INTO metas (id, familia_id, nome, conta_reserva_id, valor_alvo_centavos, prazo, criada_em) VALUES ('met_01','fam_01','Viagem','cof_01',800000,'2027-12','2026-12-07')",
    );

    const [linha] = executeSql("SELECT * FROM metas WHERE id='met_01'");
    expect(Object.keys(linha as object).sort()).toEqual(colunasEsperadas.sort());
    expect(linha).toMatchObject({
      conta_reserva_id: "cof_01",
      valor_alvo_centavos: 800000,
      visivel_filhos: 0,
      arquivada_em: null,
    });
    expect(() =>
      executeSql("INSERT INTO metas VALUES ('met_02','fam_01','X','cof_01',0,NULL,'2026-12-07',0,NULL)"),
    ).toThrow();
  }, 90_000);

  it("metas: arquivada_em nasce nula e aceita um instante ISO (FFN-T06-CA-21)", () => {
    executeSql("UPDATE metas SET arquivada_em='2026-12-15T10:00:00.000Z' WHERE id='met_01'");
    expect(executeSql("SELECT arquivada_em FROM metas WHERE id='met_01'")).toEqual([
      { arquivada_em: "2026-12-15T10:00:00.000Z" },
    ]);
  }, 90_000);

  it("metas: visivel_filhos aceita 0 e 1 e recusa outro valor (FFN-T06-CA-15)", () => {
    executeSql(
      "INSERT INTO metas VALUES ('met_03','fam_01','Y','cof_01',100,NULL,'2026-12-07',1,NULL)",
    );
    expect(executeSql("SELECT visivel_filhos FROM metas WHERE id='met_03'")).toEqual([
      { visivel_filhos: 1 },
    ]);
    expect(() =>
      executeSql("INSERT INTO metas VALUES ('met_04','fam_01','Z','cof_01',100,NULL,'2026-12-07',2,NULL)"),
    ).toThrow();
  }, 90_000);
});
