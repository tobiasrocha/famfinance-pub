/** FFN-T04-CA-23 (FFN-B-070) — importação que termina em erro não deixa transações parciais. */
import { readFileSync } from "node:fs";

import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarArmazenamentoR2 } from "../../src/importacao/adapters/armazenamento-r2";
import { criarRepositorioProcessamentoImportacoes } from "../../src/importacao/adapters/repositorio-processamento-importacoes-d1";
import { processarImportacao } from "../../src/importacao/application/processar-importacao";
import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let arquivos: R2Bucket;
let encerrar: () => Promise<void>;

const sql = (t: string) => db.prepare(t);
const ERRO = [{ linha: 0, motivo: "Falha ao processar." }];

function importacao(id: string, status: string, familia = "fam-a") {
  return sql(
    `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, criada_em)
     VALUES (?1, ?2, ?3, 'caixa', 'ofx', ?4, 'h', ?5, '2026-03-05T00:00:00.000Z')`,
  ).bind(id, familia, familia === "fam-a" ? "c1" : "c-b", `extratos/${familia}/${id}`, status);
}

function transacao(id: string, importacaoId: string, status = "nova", familia = "fam-a") {
  return sql(
    `INSERT INTO transacoes_importadas (id, familia_id, importacao_id, conta_id, data, valor_centavos, descricao, chave_duplicidade, status)
     VALUES (?1, ?2, ?3, ?4, '2026-03-01', -100, 'x', ?1, ?5)`,
  ).bind(id, familia, importacaoId, familia === "fam-a" ? "c1" : "c-b", status);
}

const contar = async (importacaoId: string, status?: string) =>
  (
    await sql(
      "SELECT count(*) AS n FROM transacoes_importadas WHERE importacao_id = ?1 AND (?2 IS NULL OR status = ?2)",
    )
      .bind(importacaoId, status ?? null)
      .first<{ n: number }>()
  )?.n;

beforeAll(async () => {
  ({ db, arquivos, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  for (const o of (await arquivos.list({ prefix: "extratos/" })).objects) await arquivos.delete(o.key);
  await db.batch([
    sql("DELETE FROM transacoes_importadas"),
    sql("DELETE FROM importacoes"),
    sql("DELETE FROM contas"),
    sql("DELETE FROM familias"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'B', '2026-01-01')"),
    sql("INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')"),
    sql("INSERT INTO contas VALUES ('c-b', 'fam-b', 'Conta B', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')"),
  ]);
});

describe("FFN-T04-CA-23 — erro apaga o parcial", () => {
  it("FFN-T04-CA-23: marcarErro deixa erro, apaga só as novas da própria importação e preserva o resto", async () => {
    await db.batch([
      importacao("i1", "processando"),
      importacao("i2", "concluida"),
      importacao("i-b", "processando", "fam-b"),
      ...Array.from({ length: 100 }, (_, n) => transacao(`p${n}`, "i1")),
      transacao("o1", "i2"),
      transacao("b1", "i-b", "nova", "fam-b"),
    ]);

    await criarRepositorioProcessamentoImportacoes(db).marcarErro("fam-a", "i1", ERRO);

    const linha = await sql("SELECT status, erros_json FROM importacoes WHERE id = 'i1'").first<{
      status: string;
      erros_json: string;
    }>();
    expect(linha?.status).toBe("erro");
    expect(JSON.parse(linha?.erros_json ?? "[]")).toEqual(ERRO);
    expect(await contar("i1", "nova")).toBe(0);
    expect(await contar("i2")).toBe(1);
    expect(await contar("i-b")).toBe(1);
  });

  it("FFN-T04-CA-23: marcarErro numa importação já concluída não apaga nada", async () => {
    await db.batch([importacao("i1", "concluida"), transacao("t1", "i1"), transacao("t2", "i1")]);

    await criarRepositorioProcessamentoImportacoes(db).marcarErro("fam-a", "i1", ERRO);

    expect((await sql("SELECT status FROM importacoes WHERE id = 'i1'").first<{ status: string }>())?.status).toBe(
      "concluida",
    );
    expect(await contar("i1")).toBe(2);
  });

  it("FFN-T04-CA-23: transação já conciliada da própria importação sobrevive", async () => {
    await db.batch([
      importacao("i1", "processando"),
      transacao("t1", "i1", "nova"),
      transacao("t2", "i1", "conciliada"),
      transacao("t3", "i1", "classificada"),
    ]);

    await criarRepositorioProcessamentoImportacoes(db).marcarErro("fam-a", "i1", ERRO);

    expect(await contar("i1", "nova")).toBe(0);
    expect(await contar("i1")).toBe(2);
  });

  it("FFN-T04-CA-23: gravação atrasada de uma entrega paralela não recria parcial numa importação em erro", async () => {
    await db.batch([importacao("i1", "processando")]);
    const repo = criarRepositorioProcessamentoImportacoes(db);
    await repo.marcarErro("fam-a", "i1", ERRO);

    await repo.gravarTransacoes("fam-a", "i1", "c1", [
      { data: "2026-03-01", valorCentavos: -100, descricao: "x", idBanco: null, documento: null, chave: "k1" },
    ]);

    expect(await contar("i1")).toBe(0);
  });

  it("FFN-T04-CA-23: depois do erro, reprocessar o mesmo arquivo dá novas = total e duplicadas = 0", async () => {
    const conteudo = new Uint8Array(
      readFileSync(new URL("../fixtures/extratos/caixa-ficticio.ofx", import.meta.url)),
    );
    await arquivos.put("extratos/fam-a/i1", conteudo);
    await db.batch([importacao("i1", "processando")]);
    const repo = criarRepositorioProcessamentoImportacoes(db);
    await repo.gravarTransacoes("fam-a", "i1", "c1", [
      { data: "2026-03-01", valorCentavos: -100, descricao: "x", idBanco: null, documento: null, chave: "k1" },
    ]);
    await repo.marcarErro("fam-a", "i1", ERRO);
    await sql("UPDATE importacoes SET status = 'recebida' WHERE id = 'i1'").run();

    const resultado = await processarImportacao(
      { importacaoId: "i1", familiaId: "fam-a" },
      { importacoes: repo, arquivos: criarArmazenamentoR2(arquivos) },
    );

    expect(resultado).toBe("concluida");
    expect(
      await sql("SELECT total_linhas, novas, duplicadas FROM importacoes WHERE id = 'i1'").first(),
    ).toEqual({ total_linhas: 4, novas: 4, duplicadas: 0 });
  });
});
