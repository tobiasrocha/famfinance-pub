/** FFN-T08-CA-02, CA-07, CA-13 e CA-14 — fluxo de caixa projetado (FFN-B-045). */
import type { D1Database } from "@cloudflare/workers-types";
import type { RelatorioFluxoProjetado } from "@famfinance/core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarFluxoPrevisto } from "../../src/lancamentos/adapters/fluxo-previsto-d1";
import { projetarRecorrencias, type Recorrencia } from "../../src/lancamentos/domain/recorrencia";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const MESES = ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"];

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (como = ADULTO) =>
  criarApp().request(
    "/api/v1/relatorios/fluxo-projetado",
    {},
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );
const fluxo = async (como = ADULTO) => {
  const resposta = await pedir(como);
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as RelatorioFluxoProjetado;
};

const lancar = (
  id: string,
  tipo: "receita" | "despesa",
  estado: "previsto" | "pago" | "cancelado",
  valor: number,
  vencimento: string,
  extra: { recorrencia?: string; familia?: string } = {},
) =>
  db
    .prepare(
      `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
         descricao_busca, valor_centavos, juros_desconto_centavos, vencimento, pago_em,
         recorrencia_id, competencia, criado_por, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, NULL, 'x', 'x', ?, 0, ?, ?, ?, ?, ?, '2026-01-01', '2026-01-01')`,
    )
    .bind(
      id,
      extra.familia ?? "fam-a",
      tipo,
      estado,
      extra.familia === "fam-b" ? "cc-b" : "cc",
      valor,
      vencimento,
      estado === "pago" ? vencimento : null,
      extra.recorrencia ?? null,
      extra.recorrencia ? vencimento.slice(0, 7) : null,
      extra.familia === "fam-b" ? "u-b" : "u-adulto",
    )
    .run();
const recorrencia = (id: string, fim: string | null, ativa = 1, categoria = "k-desp") =>
  db
    .prepare(
      `INSERT INTO recorrencias VALUES (?, 'fam-a', 'Aluguel', 200000, 'cc', ?, 5, '2026-01-01', ?, ?, 'u-adulto')`,
    )
    .bind(id, categoria, fim, ativa)
    .run();

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
  const usuario = (id: string, familia: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', '${familia}', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM transferencias",
      "DELETE FROM lancamentos",
      "DELETE FROM recorrencias",
      "DELETE FROM categorias",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'B', '2026-01-01')",
      usuario("u-adulto", "fam-a", ADULTO, "adulto"),
      usuario("u-filho", "fam-a", FILHO, "filho"),
      usuario("u-b", "fam-b", "adulto-b@example.com", "adulto"),
      "INSERT INTO contas VALUES ('cc', 'fam-a', 'cc', 'corrente', NULL, NULL, 310000, NULL, '2026-01-01')",
      "INSERT INTO contas VALUES ('cofre', 'fam-a', 'cofre', 'cofrinho', NULL, NULL, 0, NULL, '2026-01-01')",
      "INSERT INTO contas VALUES ('cc-b', 'fam-b', 'cc-b', 'corrente', NULL, NULL, 777, NULL, '2026-01-01')",
      "INSERT INTO categorias VALUES ('k-desp', 'fam-a', 'Casa', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('k-rec', 'fam-a', 'Salário', NULL, 'receita', NULL)",
    ].map((sql) => db.prepare(sql)),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe("FFN-T08-CA-14 — previstos, parcelas e atrasados", () => {
  it("FFN-T08-CA-14: o saldo parte do anterior; atrasado entra no mês atual; pagos e transferências ficam fora", async () => {
    await lancar("pg", "despesa", "pago", 10_000, "2026-12-02");
    await db
      .prepare(
        `INSERT INTO transferencias (id, familia_id, conta_origem_id, conta_destino_id,
           valor_centavos, data, tipo, criado_em)
         VALUES ('t1', 'fam-a', 'cc', 'cofre', 5000, '2027-01-03', 'aporte_reserva', '2026-01-01')`,
      )
      .run();
    await lancar("atr", "despesa", "previsto", 20_000, "2026-11-20");
    await lancar("p1", "despesa", "previsto", 50_000, "2027-01-10");
    await lancar("p2", "despesa", "previsto", 50_000, "2027-02-10");
    await lancar("p3", "despesa", "previsto", 50_000, "2027-03-10");
    await lancar("r1", "receita", "previsto", 400_000, "2027-01-20");
    await lancar("can", "despesa", "cancelado", 99_000, "2027-01-11");
    await lancar("longe", "despesa", "previsto", 77_000, "2027-06-01");

    const relatorio = await fluxo();

    expect(relatorio satisfies RelatorioFluxoProjetado).toMatchObject({
      saldoInicialCentavos: 300_000,
    });
    expect(relatorio.meses).toEqual([
      { mes: "2026-12", receitasCentavos: 0, despesasCentavos: 20_000, saldoCentavos: 280_000 },
      {
        mes: "2027-01",
        receitasCentavos: 400_000,
        despesasCentavos: 50_000,
        saldoCentavos: 630_000,
      },
      { mes: "2027-02", receitasCentavos: 0, despesasCentavos: 50_000, saldoCentavos: 580_000 },
      { mes: "2027-03", receitasCentavos: 0, despesasCentavos: 50_000, saldoCentavos: 530_000 },
      { mes: "2027-04", receitasCentavos: 0, despesasCentavos: 0, saldoCentavos: 530_000 },
      { mes: "2027-05", receitasCentavos: 0, despesasCentavos: 0, saldoCentavos: 530_000 },
    ]);
  });

  it("FFN-T08-CA-02: sempre 6 meses a partir do atual, mesmo sem nenhum previsto", async () => {
    const relatorio = await fluxo();

    expect(relatorio.meses.map((m) => m.mes)).toEqual(MESES);
    expect(relatorio.meses.every((m) => m.saldoCentavos === 310_000)).toBe(true);
    expect(relatorio.saldoInicialCentavos).toBe(310_000);
  });
});

describe("FFN-T08-CA-13 — recorrências ainda não geradas", () => {
  it("FFN-T08-CA-13: projeta onde não há previsto e não duplica o já gerado nem o cancelado", async () => {
    await recorrencia("r-ativa", null);
    await lancar("g1", "despesa", "previsto", 200_000, "2026-12-05", { recorrencia: "r-ativa" });
    await lancar("g2", "despesa", "previsto", 200_000, "2027-01-05", { recorrencia: "r-ativa" });
    await lancar("g3", "despesa", "cancelado", 200_000, "2027-02-05", { recorrencia: "r-ativa" });
    await lancar("g0", "despesa", "pago", 200_000, "2026-11-05", { recorrencia: "r-ativa" });
    await recorrencia("r-inativa", null, 0);
    await recorrencia("r-encerrada", "2026-11-30");

    const { meses } = await fluxo();

    expect(meses.map((m) => m.despesasCentavos)).toEqual([
      200_000, 200_000, 0, 200_000, 200_000, 200_000,
    ]);
  });

  it("FFN-T08-CA-13: recorrência de receita entra como receita", async () => {
    await recorrencia("r-sal", null, 1, "k-rec");

    const { meses } = await fluxo();

    expect(meses.map((m) => m.receitasCentavos)).toEqual(Array(6).fill(200_000));
    expect(meses.every((m) => m.despesasCentavos === 0)).toBe(true);
  });

  it("FFN-T08-CA-13: projetarRecorrencias só ativas, dentro do início e do fim, sem as geradas", () => {
    const base: Recorrencia = {
      id: "r1",
      descricao: "Aluguel",
      valorCentavos: 200_000,
      contaId: "cc",
      categoriaId: "k",
      diaDoMes: 31,
      inicio: "2026-01-01",
      fim: null,
      ativa: true,
      criadoPor: "u",
    };

    const lista = projetarRecorrencias(
      [base, { ...base, id: "r2", ativa: false }, { ...base, id: "r3", fim: "2027-01-31" }],
      new Set(["r1|2027-01"]),
      "2026-12",
      6,
    );

    expect(lista.filter((p) => p.recorrenciaId === "r1").map((p) => p.competencia)).toEqual([
      "2026-12",
      "2027-02",
      "2027-03",
      "2027-04",
      "2027-05",
    ]);
    expect(lista.find((p) => p.competencia === "2027-02")).toMatchObject({
      vencimento: "2027-02-28",
      valorCentavos: 200_000,
      categoriaId: "k",
    });
    expect(lista.filter((p) => p.recorrenciaId === "r3").map((p) => p.competencia)).toEqual([
      "2026-12",
      "2027-01",
    ]);
    expect(lista.some((p) => p.recorrenciaId === "r2")).toBe(false);
  });
});

describe("FFN-T08-CA-07 — só adultos e só da própria família", () => {
  it("FFN-T08-CA-07: filho recebe 403", async () => {
    expect((await pedir(FILHO)).status).toBe(403);
  });

  it("FFN-T08-CA-07: previstos e saldo da outra família não aparecem", async () => {
    await lancar("x1", "receita", "previsto", 99_000, "2027-01-10", { familia: "fam-b" });

    const relatorio = await fluxo();

    expect(relatorio.saldoInicialCentavos).toBe(310_000);
    expect(relatorio.meses.every((m) => m.receitasCentavos === 0)).toBe(true);
  });
});

/** Guarda as linhas que a consulta de lançamentos devolve: o total por mês não mostra o que foi lido. */
function espiarLancamentos(linhas: unknown[]): D1Database {
  return {
    prepare(sql: string) {
      const comando = db.prepare(sql);
      if (!sql.includes("FROM lancamentos")) return comando;
      return {
        bind: (...valores: unknown[]) => ({
          all: async () => {
            const resposta = await comando.bind(...valores).all();
            linhas.push(...resposta.results);
            return resposta;
          },
        }),
      };
    },
  } as unknown as D1Database;
}

describe("FFN-B-059 — a consulta não lê o histórico antigo de recorrências", () => {
  it("FFN-T08-CA-14: recorrência já paga antes do mês inicial não é lida; o previsto atrasado continua", async () => {
    await recorrencia("alug", null);
    await lancar("velho", "despesa", "pago", 1_000, "2026-10-05", { recorrencia: "alug" });
    await lancar("atrasado", "despesa", "previsto", 2_000, "2026-11-05", { recorrencia: "alug" });
    await lancar("atual", "despesa", "pago", 3_000, "2026-12-05", { recorrencia: "alug" });
    const linhas: { valor: number }[] = [];

    const porMes = await criarFluxoPrevisto(espiarLancamentos(linhas)).porMes(
      "fam-a",
      "2026-12",
      6,
      new Map([["k-desp", { tipo: "despesa" as const }]]),
    );

    expect(linhas.map((l) => l.valor).sort()).toEqual([2_000, 3_000]);
    expect(porMes.get("2026-12")?.despesasCentavos).toBe(2_000);
  });
});
