/** FFN-T08-CA-07, CA-10 e CA-11 — evolução de 12 meses e saldos por conta (FFN-B-044). */
import type { D1Database } from "@cloudflare/workers-types";
import type { RelatorioEvolucao, RelatorioSaldos } from "@famfinance/core";
import { ultimosMeses } from "@famfinance/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (rota: string, como = ADULTO, consulta = "") =>
  criarApp().request(
    `/api/v1/relatorios/${rota}${consulta}`,
    {},
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );
const evolucao = async (mes: string, como = ADULTO) => {
  const resposta = await pedir("evolucao-12-meses", como, `?mes=${mes}`);
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as RelatorioEvolucao;
};
const saldos = async (como = ADULTO) => {
  const resposta = await pedir("saldos", como);
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as RelatorioSaldos;
};

const lancar = (
  id: string,
  tipo: "receita" | "despesa",
  valor: number,
  pagoEm: string | null,
  conta = "cc",
  familia = "fam-a",
) =>
  db
    .prepare(
      `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
         descricao_busca, valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por,
         criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, NULL, 'x', 'x', ?, 0, '2026-12-01', ?, ?, '2026-01-01', '2026-01-01')`,
    )
    .bind(
      id,
      familia,
      tipo,
      pagoEm === null ? "previsto" : "pago",
      conta,
      valor,
      pagoEm,
      familia === "fam-a" ? "u-adulto" : "u-b",
    )
    .run();
const transferir = (id: string, tipo: string, destino: string, valor: number, data: string) =>
  db
    .prepare(
      `INSERT INTO transferencias (id, familia_id, conta_origem_id, conta_destino_id, valor_centavos,
         data, tipo, criado_em) VALUES (?, 'fam-a', 'cc', ?, ?, ?, ?, '2026-01-01')`,
    )
    .bind(id, destino, valor, data, tipo)
    .run();

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, familia: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', '${familia}', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  const conta = (id: string, familia: string, tipo: string, saldo: number, arquivada = "NULL") =>
    `INSERT INTO contas VALUES ('${id}', '${familia}', '${id}', '${tipo}', NULL, NULL, ${saldo}, ${arquivada}, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM ajustes_saldo",
      "DELETE FROM transferencias",
      "DELETE FROM lancamentos",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'B', '2026-01-01')",
      usuario("u-adulto", "fam-a", ADULTO, "adulto"),
      usuario("u-filho", "fam-a", FILHO, "filho"),
      usuario("u-b", "fam-b", "adulto-b@example.com", "adulto"),
      conta("cc", "fam-a", "corrente", 100_000),
      conta("cartao", "fam-a", "cartao", 0),
      conta("cofre", "fam-a", "cofrinho", 50_000),
      conta("velha", "fam-a", "corrente", 9_999, "'2026-06-01'"),
      conta("cc-b", "fam-b", "corrente", 777),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T08-CA-10 — evolução de 12 meses", () => {
  it("FFN-T08-CA-10: 12 meses de janeiro a dezembro, com zeros no mês sem movimento", async () => {
    await lancar("r1", "receita", 500_000, "2026-01-05");
    await lancar("d1", "despesa", 120_000, "2026-01-10");
    await lancar("d2", "despesa", 80_000, "2026-12-02");
    await transferir("t1", "aporte_reserva", "cofre", 30_000, "2026-12-03");
    await transferir("t2", "resgate_reserva", "cofre", 5_000, "2026-12-04");

    const relatorio = await evolucao("2026-12");

    expect(relatorio satisfies RelatorioEvolucao).toMatchObject({ mes: "2026-12" });
    expect(relatorio.meses.map((m) => m.mes)).toEqual(ultimosMeses("2026-12", 12));
    expect(relatorio.meses).toHaveLength(12);
    expect(relatorio.meses[0]).toEqual({
      mes: "2026-01",
      receitasCentavos: 500_000,
      despesasCentavos: 120_000,
      poupadoCentavos: 0,
    });
    expect(relatorio.meses[5]).toEqual({
      mes: "2026-06",
      receitasCentavos: 0,
      despesasCentavos: 0,
      poupadoCentavos: 0,
    });
    expect(relatorio.meses[11]).toEqual({
      mes: "2026-12",
      receitasCentavos: 0,
      despesasCentavos: 80_000,
      poupadoCentavos: 25_000,
    });
  });

  it("FFN-T08-CA-10: previsto, mês fora da janela e transferência cancelada não entram", async () => {
    await lancar("d1", "despesa", 10_000, null);
    await lancar("d2", "despesa", 20_000, "2025-12-31");
    await lancar("r1", "receita", 30_000, "2026-12-01");
    await transferir("t1", "aporte_reserva", "cofre", 7_000, "2026-12-03");
    await db.prepare("UPDATE transferencias SET cancelada_em = '2026-12-04' WHERE id = 't1'").run();

    const { meses } = await evolucao("2026-12");

    expect(meses.reduce((s, m) => s + m.despesasCentavos, 0)).toBe(0);
    expect(meses[11]).toMatchObject({ receitasCentavos: 30_000, poupadoCentavos: 0 });
  });

  it("FFN-T08-CA-10: resgate maior que o aporte dá poupado negativo; sem mes, usa o atual; mes inválido, 400", async () => {
    await transferir("t1", "resgate_reserva", "cofre", 9_000, "2026-12-03");
    expect((await evolucao("2026-12")).meses[11]?.poupadoCentavos).toBe(-9_000);
    expect((await pedir("evolucao-12-meses")).status).toBe(200);
    expect((await pedir("evolucao-12-meses", ADULTO, "?mes=2026-13")).status).toBe(400);
  });
});

describe("FFN-T08-CA-11 — saldos por conta", () => {
  it("FFN-T08-CA-11: contas ativas com cartão negativo e ajuste na reserva; arquivada fora", async () => {
    await lancar("d1", "despesa", 40_000, "2026-12-02", "cartao");
    await db
      .prepare(
        `INSERT INTO ajustes_saldo (id, familia_id, conta_id, data, novo_saldo_centavos,
           rendimento_centavos, criado_por) VALUES ('a1', 'fam-a', 'cofre', '2026-12-05', 51_200, 1_200, 'u-adulto')`,
      )
      .run();

    const relatorio = await saldos();

    const porId = new Map(relatorio.contas.map((c) => [c.id, c]));
    expect(relatorio satisfies RelatorioSaldos).toMatchObject({ totalCentavos: 111_200 });
    expect(relatorio.contas).toHaveLength(3);
    expect(porId.get("cc")).toEqual({
      id: "cc",
      nome: "cc",
      tipo: "corrente",
      saldoCentavos: 100_000,
    });
    expect(porId.get("cartao")).toMatchObject({ tipo: "cartao", saldoCentavos: -40_000 });
    expect(porId.get("cofre")).toMatchObject({ tipo: "cofrinho", saldoCentavos: 51_200 });
  });
});

describe("FFN-T08-CA-07 — só adultos e só da própria família", () => {
  it.each(["evolucao-12-meses", "saldos"])(
    "FFN-T08-CA-07: filho recebe 403 em %s",
    async (rota) => {
      expect((await pedir(rota, FILHO)).status).toBe(403);
      expect((await pedir(rota, FILHO, "?mes=lixo")).status).toBe(403);
    },
  );

  it("FFN-T08-CA-07: a outra família não aparece nos saldos nem na evolução", async () => {
    await lancar("x1", "receita", 99_000, "2026-12-01", "cc-b", "fam-b");
    expect((await saldos()).contas.map((c) => c.id)).not.toContain("cc-b");
    expect((await evolucao("2026-12")).meses[11]?.receitasCentavos).toBe(0);
  });
});
