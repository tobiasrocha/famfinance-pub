/** FFN-T04-CA-01, 15 e 16 — consumidor da fila `importacoes`, com D1 e R2 de verdade (FFN-B-066). */
import { readFileSync } from "node:fs";

import type { D1Database, MessageBatch, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import worker from "../../src/index";
import { consumirFilaImportacoes } from "../../src/importacao/drivers/consumidor-fila";
import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let arquivos: R2Bucket;
let encerrar: () => Promise<void>;
const sql = (t: string) => db.prepare(t);

function mensagem(body: unknown, attempts = 1) {
  return { body, attempts, ack: vi.fn(), retry: vi.fn() };
}
const lote = (...messages: ReturnType<typeof mensagem>[]) =>
  ({ messages }) as unknown as MessageBatch<unknown>;

const status = async () =>
  await sql("SELECT status, erros_json, novas FROM importacoes WHERE id = 'i1'").first<{
    status: string;
    erros_json: string | null;
    novas: number | null;
  }>();

beforeAll(async () => {
  ({ db, arquivos, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  const chave = "extratos/fam-a/i1";
  await arquivos.put(chave, new Uint8Array(readFileSync(new URL("../fixtures/extratos/caixa-ficticio.ofx", import.meta.url))));
  await db.batch([
    sql("DELETE FROM transacoes_importadas"),
    sql("DELETE FROM importacoes"),
    sql("DELETE FROM contas"),
    sql("DELETE FROM familias"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')"),
    sql("INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')"),
    sql(
      `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, criada_em)
       VALUES ('i1', 'fam-a', 'c1', 'caixa', 'ofx', '${chave}', 'h', 'recebida', '2026-03-05T00:00:00.000Z')`,
    ),
  ]);
});

describe("FFN-T04-CA-01 — consumidor", () => {
  it("FFN-T04-CA-01: mensagem válida processa a importação e dá ack, com log só de resultado e duração", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const m = mensagem({ importacaoId: "i1", familiaId: "fam-a" });

    await worker.queue(lote(m), { DB: db, ARQUIVOS: arquivos });

    expect(await status()).toMatchObject({ status: "concluida", novas: 4 });
    expect(m.ack).toHaveBeenCalledOnce();
    expect(m.retry).not.toHaveBeenCalled();
    const registro = JSON.stringify(log.mock.calls);
    expect(registro).toMatch(/concluida/);
    expect(registro).not.toMatch(/i1|fam-a|extratos/);
  });

  it("FFN-T04-CA-01: mensagem fora do formato dá ack sem tocar o banco nem o R2", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const mensagens = [mensagem(null), mensagem({ importacaoId: 1, familiaId: "fam-a" }), mensagem("i1")];

    await consumirFilaImportacoes(lote(...mensagens), {});

    expect(JSON.stringify(log.mock.calls)).toMatch(/descartada/);

    expect(mensagens.every((m) => m.ack.mock.calls.length === 1 && m.retry.mock.calls.length === 0)).toBe(true);
    expect((await status())?.status).toBe("recebida");
  });
});

describe("FFN-T04-CA-16 — falha e tentativas", () => {
  const quebrado = { get: () => Promise.reject(new Error("R2 fora do ar")) } as unknown as R2Bucket;

  it("FFN-T04-CA-16: falha transitória dá retry e a importação continua em processamento", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const m = mensagem({ importacaoId: "i1", familiaId: "fam-a" }, 1);

    await consumirFilaImportacoes(lote(m), { DB: db, ARQUIVOS: quebrado });

    expect(m.retry).toHaveBeenCalledOnce();
    expect(m.ack).not.toHaveBeenCalled();
    expect((await status())?.status).toBe("processando");
  });

  it("FFN-T04-CA-16: na última tentativa a importação vira erro com motivo fixo e a mensagem recebe ack", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const m = mensagem({ importacaoId: "i1", familiaId: "fam-a" }, 4);

    await consumirFilaImportacoes(lote(m), { DB: db, ARQUIVOS: quebrado });

    expect(m.ack).toHaveBeenCalledOnce();
    expect(m.retry).not.toHaveBeenCalled();
    const linha = await status();
    expect(linha?.status).toBe("erro");
    expect(JSON.parse(linha?.erros_json ?? "[]")).toEqual([{ linha: 0, motivo: "Falha ao processar." }]);
  });

  it("FFN-T04-CA-16: se nem marcar o erro for possível na última tentativa, dá retry para a fila de mortas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const m = mensagem({ importacaoId: "i1", familiaId: "fam-a" }, 4);
    const dbQuebrado = { prepare: () => { throw new Error("D1 fora do ar"); } } as unknown as D1Database;

    await consumirFilaImportacoes(lote(m), { DB: dbQuebrado, ARQUIVOS: quebrado });

    expect(m.retry).toHaveBeenCalledOnce();
    expect(m.ack).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).toMatch(/morta/);
  });
});
