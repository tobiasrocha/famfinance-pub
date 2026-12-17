/** FFN-RF-020 / FFN-T01-CA-01 — painel do mês, definições de D-06 (T-003.14). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
// 23h30 de 31/03 em São Paulo; em UTC já é abril.
const AGORA = "2026-04-01T02:30:00.000Z";

let db: D1Database;
let encerrar: () => Promise<void>;
let sequencia = 0;

const pedir = (caminho: string, como = ADULTO) =>
  criarApp().request(
    `/api/v1/painel${caminho}`,
    {},
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );

const painel = async (consulta = "") => {
  const resposta = await pedir(consulta);
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as {
    vencimentos: { descricao: string; atrasado: boolean }[];
  } & Record<string, unknown>;
};

const inserir = (sql: string, ...valores: unknown[]) =>
  db
    .prepare(sql)
    .bind(...valores)
    .run();

const conta = (id: string, saldo: number, arquivadaEm: string | null = null) =>
  inserir(
    "INSERT INTO contas VALUES (?, 'fam-a', ?, 'corrente', NULL, NULL, ?, ?, '2026-01-01')",
    id,
    id,
    saldo,
    arquivadaEm,
  );

interface Dados {
  tipo?: "despesa" | "receita";
  estado?: "previsto" | "pago" | "conciliado" | "cancelado";
  valor?: number;
  juros?: number;
  vencimento?: string;
  pagoEm?: string | null;
  contaId?: string;
  descricao?: string;
}

const lancar = ({
  tipo = "despesa",
  estado = "previsto",
  valor = 100,
  juros = 0,
  vencimento = "2026-03-31",
  pagoEm = null,
  contaId = "corrente",
  descricao = "x",
}: Dados = {}) =>
  inserir(
    `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, descricao, descricao_busca,
       valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por, criado_em, atualizado_em)
     VALUES (?, 'fam-a', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'u-adulto', '2026-01-01', '2026-01-01')`,
    `l-${String(++sequencia).padStart(4, "0")}`,
    tipo,
    estado,
    contaId,
    descricao,
    descricao,
    valor,
    juros,
    vencimento,
    pagoEm,
  );

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(AGORA) });
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM lancamentos",
      "DELETE FROM contas",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
    ].map((sql) => db.prepare(sql)),
  );
  await conta("corrente", 100_000);
});

describe("FFN-T01-CA-01 — painel mostra o mês corrente", () => {
  it("FFN-T01-CA-01: sem lançamentos, traz o mês de São Paulo zerado", async () => {
    expect(await painel()).toEqual({
      mes: "2026-03",
      atualizadoEm: AGORA,
      saldoContasCentavos: 100_000,
      previsto: { receitasCentavos: 0, despesasCentavos: 0 },
      pago: { receitasCentavos: 0, despesasCentavos: 0 },
      vencimentos: [],
    });
  });

  it("FFN-T01-CA-01: o saldo soma as contas ativas, com o cartão negativo", async () => {
    await conta("cartao", -30_000);
    await conta("antiga", 999_999, "2026-02-01");
    await lancar({ estado: "pago", valor: 1_000, pagoEm: "2026-01-10" });
    await lancar({ estado: "pago", valor: 5_000, pagoEm: "2026-03-10", contaId: "antiga" });

    expect(await painel()).toMatchObject({ saldoContasCentavos: 69_000 });
  });

  it("FFN-T01-CA-01: previsto vale pelo vencimento no mês", async () => {
    await lancar({ valor: 200, vencimento: "2026-03-01" });
    await lancar({ valor: 300, vencimento: "2026-03-31" });
    await lancar({ tipo: "receita", valor: 5_000, vencimento: "2026-03-05" });
    await lancar({ valor: 7, vencimento: "2026-02-28" });
    await lancar({ valor: 7, vencimento: "2026-04-01" });
    await lancar({ estado: "cancelado", valor: 7 });

    expect(await painel()).toMatchObject({
      previsto: { receitasCentavos: 5_000, despesasCentavos: 500 },
      pago: { receitasCentavos: 0, despesasCentavos: 0 },
    });
  });

  it("FFN-T01-CA-01: pago vale pela data de pagamento, com juros e desconto", async () => {
    const pago = { estado: "pago", vencimento: "2026-02-10", pagoEm: "2026-03-02" } as const;
    await lancar({ ...pago, valor: 1_000, juros: 50 });
    await lancar({ ...pago, tipo: "receita", valor: 2_000, juros: -100 });
    await lancar({ ...pago, estado: "conciliado", valor: 10 });
    await lancar({ estado: "pago", valor: 7, vencimento: "2026-03-30", pagoEm: "2026-04-01" });

    expect(await painel()).toMatchObject({
      previsto: { receitasCentavos: 0, despesasCentavos: 0 },
      pago: { receitasCentavos: 1_900, despesasCentavos: 1_060 },
    });
  });

  it("FFN-T01-CA-01: vencimentos trazem os atrasados e os próximos 7 dias, em ordem", async () => {
    await lancar({ vencimento: "2026-04-07", descricao: "sétimo dia" });
    await lancar({ vencimento: "2025-11-10", descricao: "atrasado antigo" });
    await lancar({ vencimento: "2026-03-31", descricao: "hoje" });
    await lancar({ vencimento: "2026-04-08", descricao: "oitavo dia" });
    await lancar({ estado: "pago", vencimento: "2026-04-02", pagoEm: "2026-03-30" });
    await lancar({ estado: "cancelado", vencimento: "2026-04-02" });

    const { vencimentos } = await painel();

    expect(vencimentos.map((v) => [v.descricao, v.atrasado])).toEqual([
      ["atrasado antigo", true],
      ["hoje", false],
      ["sétimo dia", false],
    ]);
    expect(vencimentos[1]).toEqual({
      id: expect.any(String) as unknown,
      tipo: "despesa",
      descricao: "hoje",
      valorCentavos: 100,
      vencimento: "2026-03-31",
      atrasado: false,
    });
  });

  it("FFN-RF-020: outro mês muda os totais, não o saldo nem os vencimentos", async () => {
    await lancar({ valor: 400, vencimento: "2026-02-15" });

    expect(await painel("?mes=2026-02")).toMatchObject({
      mes: "2026-02",
      saldoContasCentavos: 100_000,
      previsto: { despesasCentavos: 400 },
      vencimentos: [{ atrasado: true }],
    });
    expect(await painel("?mes=2026-05")).toMatchObject({
      previsto: { despesasCentavos: 0 },
      vencimentos: [{ vencimento: "2026-02-15" }],
    });
  });

  it.each(["?mes=2026-13", "?mes=2026-3", "?mes=", "?ano=2026"])(
    "FFN-07: %s responde 400",
    async (consulta) => {
      expect((await pedir(consulta)).status).toBe(400);
    },
  );

  it("FFN-T09-CA-02: filho recebe 403", async () => {
    expect((await pedir("", FILHO)).status).toBe(403);
  });
});
