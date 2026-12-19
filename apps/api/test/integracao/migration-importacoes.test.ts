/** FFN-B-062 — migration 0013_importacoes.sql (importacoes e transacoes_importadas). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let encerrar: () => Promise<void>;

const importacao = (id: string, extra: Record<string, unknown> = {}) => {
  const linha = {
    id,
    familia_id: "fam-a",
    conta_id: "c1",
    banco: "caixa",
    formato: "ofx",
    status: "recebida",
    criada_em: "2026-12-19T00:00:00.000Z",
    ...extra,
  };
  return db
    .prepare(
      `INSERT INTO importacoes (${Object.keys(linha).join()}) VALUES (${Object.keys(linha)
        .map(() => "?")
        .join()})`,
    )
    .bind(...Object.values(linha))
    .run();
};

const transacao = (id: string, familia: string, chave: string, extra: Record<string, unknown> = {}) => {
  const linha = {
    id,
    familia_id: familia,
    importacao_id: "i1",
    conta_id: "c1",
    data: "2026-03-02",
    valor_centavos: -15075,
    descricao: "COMPRA",
    chave_duplicidade: chave,
    status: "nova",
    ...extra,
  };
  return db
    .prepare(
      `INSERT INTO transacoes_importadas (${Object.keys(linha).join()}) VALUES (${Object.keys(linha)
        .map(() => "?")
        .join()})`,
    )
    .bind(...Object.values(linha))
    .run();
};

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  await db.prepare("DELETE FROM transacoes_importadas").run();
  await db.prepare("DELETE FROM importacoes").run();
  await db.prepare("DELETE FROM contas").run();
  await db
    .prepare(
      "INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
    )
    .run();
  await importacao("i1");
});

describe("FFN-B-062 — importacoes", () => {
  it("FFN-B-062: grava a importação e deixa os campos de resultado nulos", async () => {
    const linha = await db.prepare("SELECT * FROM importacoes WHERE id = 'i1'").first();
    expect(linha).toMatchObject({
      status: "recebida",
      total_linhas: null,
      novas: null,
      duplicadas: null,
      erros_json: null,
      arquivo_r2_chave: null,
    });
  });

  it.each([
    ["status", { status: "feita" }],
    ["formato", { formato: "xls" }],
  ])("FFN-B-062: recusa %s fora da lista", async (_campo, extra) => {
    await expect(importacao("i2", extra)).rejects.toThrow();
  });

  it("FFN-B-062: a conta precisa existir", async () => {
    await expect(importacao("i3", { conta_id: "nao-existe" })).rejects.toThrow();
  });

  it("FFN-B-062: indexa por família e data", async () => {
    const { results } = await db.prepare("PRAGMA index_list('importacoes')").all<{ name: string }>();
    expect(results.map((i) => i.name)).toContain("idx_importacoes_familia");
  });
});

describe("FFN-B-062 — transacoes_importadas", () => {
  it("FFN-B-062: a mesma chave na mesma família é recusada, em outra passa", async () => {
    await transacao("t1", "fam-a", "chave-1");
    await expect(transacao("t2", "fam-a", "chave-1")).rejects.toThrow();
    await transacao("t3", "fam-b", "chave-1");
    await transacao("t4", "fam-a", "chave-2");
  });

  it("FFN-B-062: recusa status fora da lista e importação inexistente", async () => {
    await expect(transacao("t5", "fam-a", "k5", { status: "outra" })).rejects.toThrow();
    await expect(transacao("t6", "fam-a", "k6", { importacao_id: "nao-existe" })).rejects.toThrow();
  });

  it("FFN-B-062: indexa por importação", async () => {
    const { results } = await db
      .prepare("PRAGMA index_list('transacoes_importadas')")
      .all<{ name: string }>();
    expect(results.map((i) => i.name)).toContain("idx_transacoes_importadas_importacao");
  });
});
