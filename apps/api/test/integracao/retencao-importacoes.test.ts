/** FFN-T04-CA-17 (FFN-B-067) — retenção do arquivo bruto, com D1 de verdade. */
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarArmazenamentoR2 } from "../../src/importacao/adapters/armazenamento-r2";
import { criarRepositorioRetencaoImportacoes } from "../../src/importacao/adapters/repositorio-retencao-importacoes-d1";
import { apagarArquivosAntigos } from "../../src/importacao/application/apagar-arquivos-antigos";
import worker from "../../src/index";
import { criarD1DeTeste } from "../fixtures/d1";

const AGORA = new Date("2026-12-19T06:00:00.000Z");

let db: D1Database;
let encerrar: () => Promise<void>;
const sql = (t: string) => db.prepare(t);

function r2Falso() {
  const objetos = new Set<string>();
  const balde = {
    delete: (chave: string) => {
      objetos.delete(chave);
      return Promise.resolve();
    },
  } as unknown as R2Bucket;
  return { objetos, balde };
}

function importacao(id: string, criadaEm: string, familia = "fam-a") {
  return sql(
    `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, total_linhas, novas, duplicadas, criada_em)
     VALUES (?1, ?2, 'c-1', 'caixa', 'ofx', ?3, 'h', 'concluida', 5, 4, 1, ?4)`,
  ).bind(id, familia, `extratos/${familia}/${id}`, criadaEm);
}

const chaves = async () =>
  (await sql("SELECT id, arquivo_r2_chave AS chave FROM importacoes ORDER BY id").all<{
    id: string;
    chave: string | null;
  }>()).results;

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
    sql(
      "INSERT INTO contas VALUES ('c-1', 'fam-a', 'Conta', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')",
    ),
    importacao("velha-a", "2025-11-18T00:00:00.000Z"),
    importacao("velha-b", "2025-01-01T00:00:00.000Z", "fam-b"),
    importacao("nova", "2025-12-01T00:00:00.000Z"),
    importacao("no-corte", "2025-11-19T06:00:00.000Z"),
  ]);
});

describe("FFN-T04-CA-17 — retenção do arquivo bruto", () => {
  it("FFN-T04-CA-17: apaga o arquivo e anula a chave só das importações com mais de 13 meses, mantendo contagens", async () => {
    const { balde } = r2Falso();
    const r = await apagarArquivosAntigos(
      criarRepositorioRetencaoImportacoes(db),
      criarArmazenamentoR2(balde),
      AGORA,
    );
    expect(r).toEqual({ apagados: 2, falhas: 0 });
    expect(await chaves()).toEqual([
      { id: "no-corte", chave: "extratos/fam-a/no-corte" },
      { id: "nova", chave: "extratos/fam-a/nova" },
      { id: "velha-a", chave: null },
      { id: "velha-b", chave: null },
    ]);
    const contagem = await sql("SELECT total_linhas AS t, novas, duplicadas FROM importacoes WHERE id = 'velha-a'").first();
    expect(contagem).toEqual({ t: 5, novas: 4, duplicadas: 1 });
  });

  it("FFN-T04-CA-17: segunda execução não faz nada", async () => {
    const { balde } = r2Falso();
    const repo = criarRepositorioRetencaoImportacoes(db);
    await apagarArquivosAntigos(repo, criarArmazenamentoR2(balde), AGORA);
    const r = await apagarArquivosAntigos(repo, criarArmazenamentoR2(balde), AGORA);
    expect(r).toEqual({ apagados: 0, falhas: 0 });
  });

  it("FFN-T04-CA-17: se o R2 falha, a chave fica para a próxima execução", async () => {
    const balde = { delete: () => Promise.reject(new Error("r2")) } as unknown as R2Bucket;
    const r = await apagarArquivosAntigos(
      criarRepositorioRetencaoImportacoes(db),
      criarArmazenamentoR2(balde),
      AGORA,
    );
    expect(r).toEqual({ apagados: 0, falhas: 2 });
    expect((await chaves()).filter((l) => l.chave === null)).toEqual([]);
  });

  it("FFN-T04-CA-17: o Cron roda a rotina e o log só traz contagens", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((t: string) => {
      logs.push(t);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    const { balde } = r2Falso();
    await worker.scheduled(undefined, { DB: db, ARQUIVOS: balde }).catch(() => undefined);

    expect((await chaves()).find((l) => l.id === "velha-a")?.chave).toBeNull();
    const registro = logs
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .find((l) => l.rotina === "retencao_importacoes");
    expect(Object.keys(registro ?? {}).sort()).toEqual(["apagados", "duracao_ms", "falhas", "rotina"]);
    expect(logs.join("")).not.toMatch(/extratos\//);
  });
});
