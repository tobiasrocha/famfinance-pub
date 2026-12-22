/** FFN-T04-CA-24 (FFN-B-070) — o Cron encerra importações presas, com D1 de verdade. */
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarRepositorioImportacoes } from "../../src/importacao/adapters/repositorio-importacoes-d1";
import { criarRepositorioRetencaoImportacoes } from "../../src/importacao/adapters/repositorio-retencao-importacoes-d1";
import { encerrarImportacoesPresas } from "../../src/importacao/application/encerrar-importacoes-presas";
import worker from "../../src/index";
import { criarD1DeTeste } from "../fixtures/d1";

const AGORA = new Date("2026-12-22T06:00:00.000Z");
const ANTIGA = "2026-12-22T03:00:00.000Z";
const RECENTE = "2026-12-22T05:00:00.000Z";

let db: D1Database;
let encerrar: () => Promise<void>;
const sql = (t: string) => db.prepare(t);

function importacao(id: string, status: string, criadaEm: string, familia = "fam-a") {
  return sql(
    `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, total_linhas, novas, duplicadas, criada_em)
     VALUES (?1, ?2, ?3, 'caixa', 'ofx', ?4, 'h', ?5, NULL, NULL, NULL, ?6)`,
  ).bind(id, familia, familia === "fam-a" ? "c1" : "c-b", `extratos/${familia}/${id}`, status, criadaEm);
}

function transacao(id: string, importacaoId: string, status = "nova", familia = "fam-a") {
  return sql(
    `INSERT INTO transacoes_importadas (id, familia_id, importacao_id, conta_id, data, valor_centavos, descricao, chave_duplicidade, status)
     VALUES (?1, ?2, ?3, ?4, '2026-03-01', -100, 'x', ?1, ?5)`,
  ).bind(id, familia, importacaoId, familia === "fam-a" ? "c1" : "c-b", status);
}

const estado = async (id: string) =>
  await sql("SELECT status, erros_json FROM importacoes WHERE id = ?").bind(id).first<{
    status: string;
    erros_json: string | null;
  }>();
const contar = async (importacaoId: string) =>
  (
    await sql("SELECT count(*) AS n FROM transacoes_importadas WHERE importacao_id = ?")
      .bind(importacaoId)
      .first<{ n: number }>()
  )?.n;
const presas = async () =>
  (
    await sql("SELECT count(*) AS n FROM importacoes WHERE status IN ('recebida','processando')").first<{
      n: number;
    }>()
  )?.n;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await db.batch([
    sql("DELETE FROM transacoes_importadas"),
    sql("DELETE FROM importacoes"),
    sql("DELETE FROM contas"),
    sql("DELETE FROM familias"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'B', '2026-01-01')"),
    sql("INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')"),
    sql("INSERT INTO contas VALUES ('c-b', 'fam-b', 'Conta B', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')"),
    importacao("rec", "recebida", ANTIGA),
    importacao("proc", "processando", ANTIGA),
    importacao("proc-b", "processando", ANTIGA, "fam-b"),
    importacao("fresca", "processando", RECENTE),
    importacao("velha-ok", "concluida", ANTIGA),
    transacao("t1", "proc"),
    transacao("t2", "proc"),
    transacao("t3", "proc", "conciliada"),
    transacao("tb", "proc-b", "nova", "fam-b"),
    transacao("tf", "fresca"),
    transacao("to", "velha-ok"),
  ]);
});

describe("FFN-T04-CA-24 — Cron encerra as presas", () => {
  it("FFN-T04-CA-24: recebida e processando antigas viram erro com Tempo esgotado e perdem as novas, em qualquer família", async () => {
    const r = await encerrarImportacoesPresas(criarRepositorioRetencaoImportacoes(db), AGORA);

    expect(r).toEqual({ encerradas: 3 });
    for (const id of ["rec", "proc", "proc-b"]) {
      const e = await estado(id);
      expect(e?.status).toBe("erro");
      expect(JSON.parse(e?.erros_json ?? "[]")).toEqual([{ linha: 0, motivo: "Tempo esgotado." }]);
    }
    expect(await contar("proc")).toBe(1);
    expect(await contar("proc-b")).toBe(0);
  });

  it("FFN-T04-CA-24: processando com menos de 2 h e concluída antiga não mudam", async () => {
    await encerrarImportacoesPresas(criarRepositorioRetencaoImportacoes(db), AGORA);

    expect((await estado("fresca"))?.status).toBe("processando");
    expect((await estado("velha-ok"))?.status).toBe("concluida");
    expect(await contar("fresca")).toBe(1);
    expect(await contar("velha-ok")).toBe(1);
  });

  it("FFN-T04-CA-24: repetir não encerra mais nada e a contagem do limite por família cai", async () => {
    const repo = criarRepositorioRetencaoImportacoes(db);
    const contagem = async () =>
      (await criarRepositorioImportacoes(db).contarRecentes("fam-a", "2026-12-21T06:00:00.000Z")).emAndamento;
    const antes = await contagem();
    await encerrarImportacoesPresas(repo, AGORA);

    expect(await encerrarImportacoesPresas(repo, AGORA)).toEqual({ encerradas: 0 });
    expect(await contagem()).toBe(antes - 2);
    expect(await presas()).toBe(1);
  });

  it("FFN-T04-CA-24: o Cron roda a rotina e o log só traz a contagem, sem ids", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((t: string) => {
      logs.push(t);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    const balde = { delete: () => Promise.resolve() } as unknown as R2Bucket;

    await worker.scheduled(undefined, { DB: db, ARQUIVOS: balde }).catch(() => undefined);

    expect((await estado("proc"))?.status).toBe("erro");
    const registro = logs
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .find((l) => l.rotina === "importacoes_presas");
    expect(Object.keys(registro ?? {}).sort()).toEqual(["duracao_ms", "encerradas", "rotina"]);
    expect(registro?.encerradas).toBe(3);
    expect(logs.join("")).not.toMatch(/extratos\/|proc|fam-/);
  });
});
