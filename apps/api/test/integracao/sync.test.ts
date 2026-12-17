/** FFN-T02-CA-02 / FFN-ADR-011 / FFN-ADR-012 — POST /api/v1/sync (T-003.10). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;
let contaId: string;
let mercado: string;

const chave = (n: number) => `01JFFNSYNC${String(n).padStart(16, "0")}`;

async function pedir(caminho: string, corpo?: unknown, como = ADULTO, banco = db) {
  const init: RequestInit =
    corpo === undefined
      ? {}
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(corpo),
        };
  return criarApp().request(`/api/v1${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: banco,
  });
}

const operacao = (n: number, mudancas: Record<string, unknown> = {}) => ({
  clientId: chave(n),
  tipo: "lancamento.criar",
  criadoEm: "2026-12-08T12:00:00.000Z",
  payload: {
    tipo: "despesa",
    contaId,
    categoriaId: mercado,
    valorCentavos: 4590,
    vencimento: "2026-12-08",
    pagoEm: "2026-12-08",
    ...mudancas,
  },
});

const sincronizar = async (operacoes: unknown) =>
  (await (await pedir("/sync", operacoes)).json()) as {
    clientId: string;
    resultado: string;
    motivo?: string;
  }[];

const contar = async (sql: string) => (await db.prepare(sql).all()).results.length;
const gravados = () => contar("SELECT id FROM lancamentos");
const auditados = () => contar("SELECT id FROM log_auditoria WHERE entidade = 'lancamento'");

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM lancamentos",
      "DELETE FROM categorias",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM feature_flags",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
    ].map((sql) => db.prepare(sql)),
  );
  const conta = await pedir("/contas", {
    nome: "Corrente",
    tipo: "corrente",
    saldoInicialCentavos: 100_000,
  });
  contaId = ((await conta.json()) as { id: string }).id;
  const categorias = (await (await pedir("/categorias")).json()) as { id: string; nome: string }[];
  mercado = categorias.find((c) => c.nome === "Mercado")?.id ?? "";
});

describe("FFN-T02-CA-02 — sincronização", () => {
  it("FFN-ADR-011: o clientId vira o id do lançamento", async () => {
    const resposta = await pedir("/sync", [operacao(1), operacao(2)]);

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual([
      { clientId: chave(1), resultado: "aplicada" },
      { clientId: chave(2), resultado: "aplicada" },
    ]);
    const { itens } = (await (await pedir("/lancamentos")).json()) as {
      itens: { id: string; estado: string }[];
    };
    expect(itens.map((item) => item.id).sort()).toEqual([chave(1), chave(2)]);
    expect(itens[0]?.estado).toBe("pago");
    expect(await auditados()).toBe(2);
  });

  it("FFN-T02-CA-02: o reenvio vira duplicada, sem gravar nem auditar de novo", async () => {
    await sincronizar([operacao(1)]);

    expect(await sincronizar([operacao(1), operacao(1, { valorCentavos: 1 })])).toEqual([
      { clientId: chave(1), resultado: "duplicada" },
      { clientId: chave(1), resultado: "duplicada" },
    ]);
    expect(await gravados()).toBe(1);
    expect(await auditados()).toBe(1);
  });

  it("FFN-ADR-012: item rejeitado não derruba o lote", async () => {
    const resultados = await sincronizar([
      operacao(1, { valorCentavos: -5 }),
      operacao(2, { contaId: "01JFFNC0NTAINEXISTENTE0001" }),
      operacao(3),
    ]);

    expect(resultados).toEqual([
      { clientId: chave(1), resultado: "rejeitada", motivo: "validacao" },
      { clientId: chave(2), resultado: "rejeitada", motivo: "nao_encontrado" },
      { clientId: chave(3), resultado: "aplicada" },
    ]);
    expect(await gravados()).toBe(1);
  });

  it.each([
    ["corpo que não é lista", () => operacao(1)],
    ["mais de 10 operações", () => Array.from({ length: 11 }, (_, n) => operacao(n))],
    ["clientId que não é ULID", () => [{ ...operacao(1), clientId: "abc" }]],
    ["outro tipo de operação", () => [{ ...operacao(1), tipo: "lancamento.editar" }]],
    ["operação sem conteúdo", () => [{ ...operacao(1), payload: undefined }]],
    ["campo desconhecido", () => [{ ...operacao(1), familiaId: "fam-b" }]],
  ])("FFN-ADR-012: envelope inválido (%s) dá 400 e nada grava", async (_caso, corpo) => {
    expect((await pedir("/sync", corpo())).status).toBe(400);
    expect(await gravados()).toBe(0);
  });

  it("FFN-ADR-003: um bloco de 10 cabe no limite de 50 consultas do D1", async () => {
    const preparar = vi.fn(db.prepare.bind(db));
    const contado = { prepare: preparar, batch: db.batch.bind(db) } as unknown as D1Database;

    await pedir(
      "/sync",
      Array.from({ length: 10 }, (_, n) => operacao(n)),
      ADULTO,
      contado,
    );

    expect(await gravados()).toBe(10);
    expect(preparar.mock.calls.length).toBeLessThanOrEqual(40);
  });

  it("FFN-T09-CA-02: filho recebe 403, mesmo com itens inválidos", async () => {
    for (const lote of [[operacao(1)], [operacao(2, { valorCentavos: 0 })], []]) {
      expect((await pedir("/sync", lote, FILHO)).status).toBe(403);
    }
    expect(await gravados()).toBe(0);
  });

  it("FFN-16: o log do lote só tem as contagens", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await sincronizar([operacao(1, { descricao: "Segredo" }), operacao(2, { valorCentavos: 0 })]);

    const linhas = log.mock.calls.map(([linha]) => JSON.parse(String(linha)) as object);
    log.mockRestore();
    const doLote = linhas.find((linha) => "aplicadas" in linha);
    expect(doLote).toEqual({
      request_id: expect.any(String) as unknown,
      aplicadas: 1,
      duplicadas: 0,
      rejeitadas: 1,
    });
    expect(JSON.stringify(linhas)).not.toMatch(/Segredo|4590|01JFFNSYNC/);
  });
});
