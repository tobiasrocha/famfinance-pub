/** FFN-T08-CA-01, CA-04, CA-06 e CA-07 — relatório por categoria x orçamento (FFN-B-043). */
import type { D1Database } from "@cloudflare/workers-types";
import type { RelatorioCategoriaOrcamento } from "@famfinance/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const ADULTO_B = "adulto-b@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (como: string, consulta = "") =>
  criarApp().request(
    `/api/v1/relatorios/categoria-orcamento${consulta}`,
    {},
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );
const ver = async (mes: string, como = ADULTO) => {
  const resposta = await pedir(como, `?mes=${mes}`);
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as RelatorioCategoriaOrcamento;
};

const pagar = (
  id: string,
  categoria: string,
  valor: number,
  pagoEm: string | null,
  familia = "fam-a",
) =>
  db
    .prepare(
      `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
         descricao_busca, valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por,
         criado_em, atualizado_em)
       VALUES (?, ?, 'despesa', ?, ?, ?, 'x', 'x', ?, 0, '2026-12-01', ?, ?, '2026-01-01', '2026-01-01')`,
    )
    .bind(
      id,
      familia,
      pagoEm === null ? "previsto" : "pago",
      familia === "fam-a" ? "cc" : "cc-b",
      categoria,
      valor,
      pagoEm,
      familia === "fam-a" ? "u-adulto" : "u-b",
    )
    .run();
const limite = (id: string, categoria: string, mes: string, valor: number, familia = "fam-a") =>
  db
    .prepare("INSERT INTO orcamentos VALUES (?, ?, ?, ?, ?)")
    .bind(id, familia, categoria, mes, valor)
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
  await db.batch(
    [
      "DELETE FROM orcamentos",
      "DELETE FROM lancamentos",
      "DELETE FROM categorias",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'B', '2026-01-01')",
      usuario("u-adulto", "fam-a", ADULTO, "adulto"),
      usuario("u-filho", "fam-a", FILHO, "filho"),
      usuario("u-b", "fam-b", ADULTO_B, "adulto"),
      "INSERT INTO contas VALUES ('cc', 'fam-a', 'cc', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
      "INSERT INTO contas VALUES ('cc-b', 'fam-b', 'cc', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
      "INSERT INTO categorias VALUES ('mercado', 'fam-a', 'Mercado', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('lazer', 'fam-a', 'Lazer', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('saude', 'fam-a', 'Saúde', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('antiga', 'fam-a', 'Antiga', NULL, 'despesa', '2026-06-01')",
      "INSERT INTO categorias VALUES ('mercado-b', 'fam-b', 'Mercado B', NULL, 'despesa', NULL)",
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T08-CA-01 — despesas por categoria contra o orçamento", () => {
  it("FFN-T08-CA-01: mostra gasto, limite e porcentagem, do maior gasto para o menor", async () => {
    await limite("o1", "mercado", "2026-12", 150_000);
    await limite("o2", "lazer", "2026-12", 10_000);
    await pagar("p1", "mercado", 120_000, "2026-12-10");
    await pagar("p2", "lazer", 5_000, "2026-12-11");

    const relatorio = await ver("2026-12");

    expect(relatorio satisfies RelatorioCategoriaOrcamento).toEqual({
      mes: "2026-12",
      itens: [
        {
          categoriaId: "mercado",
          nome: "Mercado",
          arquivada: false,
          limiteCentavos: 150_000,
          gastoCentavos: 120_000,
          percentual: 80,
        },
        {
          categoriaId: "lazer",
          nome: "Lazer",
          arquivada: false,
          limiteCentavos: 10_000,
          gastoCentavos: 5_000,
          percentual: 50,
        },
      ],
    });
  });

  it("FFN-T08-CA-01: sem mes, usa o mês atual; mes inválido é 400", async () => {
    expect((await pedir(ADULTO)).status).toBe(200);
    expect((await pedir(ADULTO, "?mes=2026-13")).status).toBe(400);
    expect((await pedir(ADULTO, "?mes=abc")).status).toBe(400);
  });
});

describe("FFN-T08-CA-04 — o que conta como gasto e como limite", () => {
  it("FFN-T08-CA-04: só despesa paga no mês conta; previsto e pago em outro mês ficam de fora", async () => {
    await limite("o1", "mercado", "2026-12", 100_000);
    await pagar("p1", "mercado", 30_000, "2026-12-10");
    await pagar("p2", "mercado", 70_000, null);
    await pagar("p3", "mercado", 90_000, "2026-11-30");

    const { itens } = await ver("2026-12");

    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ gastoCentavos: 30_000, percentual: 30 });
  });

  it("FFN-T08-CA-04: lançamento cancelado não conta como gasto", async () => {
    await limite("o1", "mercado", "2026-12", 100_000);
    await pagar("p1", "mercado", 30_000, "2026-12-10");
    await pagar("p2", "mercado", 50_000, "2026-12-11");
    await db.prepare("UPDATE lancamentos SET estado = 'cancelado' WHERE id = 'p2'").run();

    expect((await ver("2026-12")).itens).toMatchObject([{ gastoCentavos: 30_000, percentual: 30 }]);
  });

  it("FFN-T08-CA-04: limite 0 com gasto aparece com porcentagem nula", async () => {
    await limite("o1", "mercado", "2026-12", 0);
    await pagar("p1", "mercado", 5_000, "2026-12-10");

    expect((await ver("2026-12")).itens).toMatchObject([
      { limiteCentavos: 0, gastoCentavos: 5_000, percentual: null },
    ]);
  });

  it("FFN-T08-CA-04: categoria sem limite tem limite e percentual nulos", async () => {
    await pagar("p1", "lazer", 5_000, "2026-12-02");

    expect((await ver("2026-12")).itens).toEqual([
      {
        categoriaId: "lazer",
        nome: "Lazer",
        arquivada: false,
        limiteCentavos: null,
        gastoCentavos: 5_000,
        percentual: null,
      },
    ]);
  });

  it("FFN-T08-CA-04: limite sem gasto mostra 0 e 0%", async () => {
    await limite("o1", "saude", "2026-12", 20_000);

    expect((await ver("2026-12")).itens).toEqual([
      {
        categoriaId: "saude",
        nome: "Saúde",
        arquivada: false,
        limiteCentavos: 20_000,
        gastoCentavos: 0,
        percentual: 0,
      },
    ]);
  });

  it("FFN-T08-CA-04: arquivada só aparece se teve gasto no mês", async () => {
    await limite("o1", "antiga", "2026-12", 20_000);
    expect((await ver("2026-12")).itens).toEqual([]);

    await pagar("p1", "antiga", 1_000, "2026-12-03");
    expect((await ver("2026-12")).itens).toMatchObject([
      { categoriaId: "antiga", arquivada: true, gastoCentavos: 1_000 },
    ]);
  });

  it("FFN-T08-CA-04: empate no gasto ordena pelo nome", async () => {
    await pagar("p1", "saude", 1_000, "2026-12-03");
    await pagar("p2", "lazer", 1_000, "2026-12-03");

    expect((await ver("2026-12")).itens.map((i) => i.nome)).toEqual(["Lazer", "Saúde"]);
  });
});

describe("FFN-T08-CA-06 — mês sem dados", () => {
  it("FFN-T08-CA-06: devolve itens vazios", async () => {
    expect(await ver("2026-10")).toEqual({ mes: "2026-10", itens: [] });
  });
});

describe("FFN-T08-CA-07 — só adultos e só da família", () => {
  it("FFN-T08-CA-07: o filho recebe 403, mesmo com mes inválido", async () => {
    expect((await pedir(FILHO, "?mes=2026-12")).status).toBe(403);
    expect((await pedir(FILHO, "?mes=abc")).status).toBe(403);
  });

  it("FFN-T08-CA-07: dados de outra família nunca aparecem", async () => {
    await limite("o1", "mercado", "2026-12", 100_000);
    await pagar("p1", "mercado", 30_000, "2026-12-10");
    await limite("ob", "mercado-b", "2026-12", 555_000, "fam-b");
    await pagar("pb", "mercado-b", 444_000, "2026-12-10", "fam-b");

    const deA = await ver("2026-12");
    expect(deA.itens.map((i) => i.categoriaId)).toEqual(["mercado"]);
    const deB = await ver("2026-12", ADULTO_B);
    expect(deB.itens).toMatchObject([{ categoriaId: "mercado-b", gastoCentavos: 444_000 }]);
  });
});
