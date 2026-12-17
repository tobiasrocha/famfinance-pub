/** FFN-RF-005 / FFN-RN-004 / FFN-T03-CA-02 — compra parcelada (T-003.23). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { parcelar } from "../../src/lancamentos/domain/parcelamento";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const CHAVE = "01JFFNPARCE000000000000001";

const BOLETO = {
  tipo: "despesa",
  contaId: "c1",
  categoriaId: "k1",
  descricao: "Boleto",
  totalCentavos: 100_000,
  parcelas: 3,
  primeiroVencimento: "2026-04-10",
};

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (corpo: unknown = BOLETO, como = ADULTO) =>
  criarApp().request(
    "/api/v1/parcelamentos",
    {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": CHAVE },
      body: JSON.stringify(corpo),
    },
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );

const linhas = async (sql: string) => (await db.prepare(sql).all()).results;

const gravados = () =>
  linhas(
    `SELECT valor_centavos, vencimento, estado, parcela_numero, descricao FROM lancamentos
     ORDER BY parcela_numero`,
  );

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
      "DELETE FROM parcelamentos",
      "DELETE FROM categorias",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
      "INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
      "INSERT INTO categorias VALUES ('k1', 'fam-a', 'Casa', NULL, 'despesa', NULL)",
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-RN-004 — divisão e datas", () => {
  it("FFN-RN-004: a sobra vai na última parcela", () => {
    expect(parcelar(100_000, 3, "2026-04-10").map((p) => p.valorCentavos)).toEqual([
      33_333, 33_333, 33_334,
    ]);
  });

  it("FFN-RN-004: dia 31 usa o fim do mês curto sem acumular o ajuste", () => {
    expect(parcelar(400, 5, "2027-12-31").map((p) => p.vencimento)).toEqual([
      "2027-12-31",
      "2028-01-31",
      "2028-02-29",
      "2028-03-31",
      "2028-04-30",
    ]);
  });
});

describe("FFN-RF-005 — parcelar", () => {
  it("FFN-T03-CA-02: três previstos mensais e um registro no histórico", async () => {
    const resposta = await pedir();

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toMatchObject({
      id: CHAVE,
      lancamentos: [
        { parcelaNumero: 1, parcelamentoId: CHAVE, valorCentavos: 33_333 },
        { parcelaNumero: 2 },
        { parcelaNumero: 3, valorCentavos: 33_334 },
      ],
    });
    const parcela = (numero: number, valor: number, vencimento: string) => ({
      valor_centavos: valor,
      vencimento,
      estado: "previsto",
      parcela_numero: numero,
      descricao: "Boleto",
    });
    expect(await gravados()).toEqual([
      parcela(1, 33_333, "2026-04-10"),
      parcela(2, 33_333, "2026-05-10"),
      parcela(3, 33_334, "2026-06-10"),
    ]);
    expect(await linhas("SELECT entidade, acao FROM log_auditoria")).toEqual([
      { entidade: "parcelamento", acao: "criar" },
    ]);
  });

  it("FFN-RF-005: 120 parcelas cabem em um pedido", async () => {
    const resposta = await pedir({ ...BOLETO, parcelas: 120 });

    expect(resposta.status).toBe(201);
    expect(await gravados()).toHaveLength(120);
  });

  it("FFN-ADR-011: repetir a chave devolve as mesmas parcelas", async () => {
    const primeira: unknown = await (await pedir()).json();
    const segunda = await pedir();

    expect(segunda.status).toBe(200);
    expect(await segunda.json()).toEqual(primeira);
    expect(await gravados()).toHaveLength(3);
    expect(await linhas("SELECT id FROM log_auditoria")).toHaveLength(1);
  });

  it.each([
    [{ totalCentavos: 2 }, 422],
    [{ categoriaId: "nao-existe" }, 404],
    [{ parcelas: 1 }, 400],
    [{ parcelas: 121 }, 400],
    [{ primeiroVencimento: "2026-02-30" }, 400],
  ])("FFN-RF-005: recusa %o sem gravar nada", async (mudanca, status) => {
    const resposta = await pedir({ ...BOLETO, ...mudanca });

    expect(resposta.status).toBe(status);
    expect(await linhas("SELECT id FROM parcelamentos")).toEqual([]);
    expect(await gravados()).toEqual([]);
  });

  it("FFN-08: filho não parcela", async () => {
    expect((await pedir(BOLETO, FILHO)).status).toBe(403);
  });
});
