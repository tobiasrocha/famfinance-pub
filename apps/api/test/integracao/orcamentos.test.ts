/** FFN-T06-CA-01, CA-06, CA-07 e CA-08 — orçamento por categoria e mês (B-026.3). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const ADULTO_B = "adulto-b@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (como: string, metodo: string, caminho: string, corpo?: unknown) => {
  const init: RequestInit = { method: metodo };
  if (corpo !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request(`/api/v1/orcamentos${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
};

const definir = (mes: string, limites: unknown[], como = ADULTO) =>
  pedir(como, "PUT", "", { mes, limites });
const ver = async (mes: string, como = ADULTO) => {
  const resposta = await pedir(como, "GET", `?mes=${mes}`);
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as {
    mes: string;
    itens: { categoriaId: string; limiteCentavos: number | null; consumoCentavos: number }[];
  };
};
const linhas = async () =>
  (
    await db
      .prepare(
        "SELECT familia_id, categoria_id, mes, limite_centavos FROM orcamentos ORDER BY familia_id, categoria_id, mes",
      )
      .all<{ familia_id: string; categoria_id: string; mes: string; limite_centavos: number }>()
  ).results;

const pagar = (id: string, categoria: string, valor: number, pagoEm: string, familia = "fam-a") =>
  db
    .prepare(
      `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
         descricao_busca, valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por,
         criado_em, atualizado_em)
       VALUES (?, ?, 'despesa', 'pago', 'cc', ?, 'x', 'x', ?, 0, ?, ?, 'u-adulto', '2026-01-01', '2026-01-01')`,
    )
    .bind(id, familia, categoria, valor, pagoEm, pagoEm)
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
      "INSERT INTO categorias VALUES ('mercado', 'fam-a', 'Mercado', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('lazer', 'fam-a', 'Lazer', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('salario', 'fam-a', 'Salário', NULL, 'receita', NULL)",
      "INSERT INTO categorias VALUES ('antiga', 'fam-a', 'Antiga', NULL, 'despesa', '2026-06-01')",
      "INSERT INTO categorias VALUES ('mercado-b', 'fam-b', 'Mercado', NULL, 'despesa', NULL)",
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T06-CA-01 — definir orçamento", () => {
  it("FFN-T06-CA-01: o adulto define R$ 1.500 e a consulta mostra o consumo contra o limite", async () => {
    await pagar("p1", "mercado", 120_000, "2026-12-10");
    await pagar("p2", "mercado", 40_000, "2026-11-10");

    const resposta = await definir("2026-12", [
      { categoriaId: "mercado", limiteCentavos: 150_000 },
    ]);

    expect(resposta.status).toBe(200);
    expect(await ver("2026-12")).toEqual({
      mes: "2026-12",
      itens: [{ categoriaId: "mercado", limiteCentavos: 150_000, consumoCentavos: 120_000 }],
    });
  });

  it("FFN-T06-CA-01: categoria só com consumo aparece sem limite, e a de outro mês não", async () => {
    await pagar("p1", "lazer", 5_000, "2026-12-02");
    await definir("2026-11", [{ categoriaId: "mercado", limiteCentavos: 1 }]);

    expect(await ver("2026-12")).toEqual({
      mes: "2026-12",
      itens: [{ categoriaId: "lazer", limiteCentavos: null, consumoCentavos: 5_000 }],
    });
  });

  it("FFN-T06-CA-01: limite null remove o limite e o registro fica na auditoria", async () => {
    await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: 100 }]);
    await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: null }]);

    expect(await linhas()).toEqual([]);
    const auditoria = await db
      .prepare("SELECT entidade, acao FROM log_auditoria WHERE entidade = 'orcamento'")
      .all();
    expect(auditoria.results).toEqual([
      { entidade: "orcamento", acao: "definir" },
      { entidade: "orcamento", acao: "definir" },
    ]);
  });

  it("FFN-T06-CA-01: duas definições da mesma categoria deixam 1 linha com o último valor", async () => {
    await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: 100 }]);
    await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: 250 }]);

    expect(await linhas()).toEqual([
      { familia_id: "fam-a", categoria_id: "mercado", mes: "2026-12", limite_centavos: 250 },
    ]);
  });

  it("FFN-T06-CA-01: mês ou corpo fora da forma dá 400", async () => {
    expect((await pedir(ADULTO, "GET", "?mes=2026-13")).status).toBe(400);
    expect((await definir("2026-12", [])).status).toBe(400);
    expect(
      (await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: 1.5 }])).status,
    ).toBe(400);
    const muitos = Array.from({ length: 51 }, (_, i) => ({
      categoriaId: `c${i}`,
      limiteCentavos: 1,
    }));
    expect((await definir("2026-12", muitos)).status).toBe(400);
    expect((await pedir(ADULTO, "PUT", "", { mes: "2026-12", limites: [], x: 1 })).status).toBe(
      400,
    );
  });
});

describe("FFN-T06-CA-06 — copiar o orçamento do mês anterior", () => {
  it("FFN-T06-CA-06: Lazer ganha o limite de novembro e o de Mercado em dezembro não muda", async () => {
    await definir("2026-11", [
      { categoriaId: "mercado", limiteCentavos: 100_000 },
      { categoriaId: "lazer", limiteCentavos: 30_000 },
    ]);
    await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: 150_000 }]);

    const resposta = await pedir(ADULTO, "POST", "/copia", { de: "2026-11", para: "2026-12" });

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ copiados: 1 });
    expect((await ver("2026-12")).itens).toEqual([
      { categoriaId: "lazer", limiteCentavos: 30_000, consumoCentavos: 0 },
      { categoriaId: "mercado", limiteCentavos: 150_000, consumoCentavos: 0 },
    ]);
  });

  it("FFN-T06-CA-06: copiar duas vezes não duplica nem altera, e o PUT depois da cópia vence", async () => {
    await definir("2026-11", [{ categoriaId: "lazer", limiteCentavos: 30_000 }]);

    const primeira = await pedir(ADULTO, "POST", "/copia", { de: "2026-11", para: "2026-12" });
    const segunda = await pedir(ADULTO, "POST", "/copia", { de: "2026-11", para: "2026-12" });

    expect(await primeira.json()).toEqual({ copiados: 1 });
    expect(await segunda.json()).toEqual({ copiados: 0 });
    await definir("2026-12", [{ categoriaId: "lazer", limiteCentavos: 99 }]);
    expect((await linhas()).filter((l) => l.mes === "2026-12")).toEqual([
      { familia_id: "fam-a", categoria_id: "lazer", mes: "2026-12", limite_centavos: 99 },
    ]);
  });

  it("FFN-T06-CA-06: não copia o orçamento de outra família", async () => {
    await definir("2026-11", [{ categoriaId: "mercado-b", limiteCentavos: 7 }], ADULTO_B);

    const resposta = await pedir(ADULTO, "POST", "/copia", { de: "2026-11", para: "2026-12" });

    expect(await resposta.json()).toEqual({ copiados: 0 });
    expect((await linhas()).filter((l) => l.mes === "2026-12")).toEqual([]);
  });

  it("FFN-T06-CA-06: meses iguais ou fora do formato são recusados", async () => {
    expect((await pedir(ADULTO, "POST", "/copia", { de: "2026-12", para: "2026-12" })).status).toBe(
      422,
    );
    expect((await pedir(ADULTO, "POST", "/copia", { de: "2026-1", para: "2026-12" })).status).toBe(
      400,
    );
  });
});

describe("FFN-T06-CA-07 — validação do limite", () => {
  it("FFN-T06-CA-07: limite negativo dá 422 e o zero é aceito", async () => {
    const negativo = await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: -1 }]);
    expect(negativo.status).toBe(422);
    expect(await linhas()).toEqual([]);

    expect((await definir("2026-12", [{ categoriaId: "mercado", limiteCentavos: 0 }])).status).toBe(
      200,
    );
    expect((await linhas()).map((l) => l.limite_centavos)).toEqual([0]);
  });

  it("FFN-T06-CA-07: acima de R$ 100 milhões dá 422 e o teto é aceito", async () => {
    const acima = await definir("2026-12", [
      { categoriaId: "mercado", limiteCentavos: 10_000_000_001 },
    ]);
    expect(acima.status).toBe(422);

    const teto = await definir("2026-12", [
      { categoriaId: "mercado", limiteCentavos: 10_000_000_000 },
    ]);
    expect(teto.status).toBe(200);
  });

  it("FFN-T06-CA-07: categoria de receita ou arquivada dá 422", async () => {
    for (const categoriaId of ["salario", "antiga"]) {
      const resposta = await definir("2026-12", [{ categoriaId, limiteCentavos: 100 }]);
      expect(resposta.status).toBe(422);
    }
    expect(await linhas()).toEqual([]);
  });

  it("FFN-T06-CA-07: categoria inexistente ou de outra família dá 404, sem vazar nem gravar", async () => {
    for (const categoriaId of ["nao-existe", "mercado-b"]) {
      const resposta = await definir("2026-12", [{ categoriaId, limiteCentavos: 100 }]);
      expect(resposta.status).toBe(404);
    }
    expect(await linhas()).toEqual([]);
  });

  it("FFN-T06-CA-07: categoria repetida na lista dá 422", async () => {
    const resposta = await definir("2026-12", [
      { categoriaId: "mercado", limiteCentavos: 1 },
      { categoriaId: "mercado", limiteCentavos: 2 },
    ]);
    expect(resposta.status).toBe(422);
    expect(await linhas()).toEqual([]);
  });

  it("FFN-T06-CA-07: lote com um item inválido não grava nenhum", async () => {
    const resposta = await definir("2026-12", [
      { categoriaId: "mercado", limiteCentavos: 100 },
      { categoriaId: "lazer", limiteCentavos: -5 },
    ]);
    expect(resposta.status).toBe(422);
    expect(await linhas()).toEqual([]);
  });
});

describe("FFN-T06-CA-08 — só adultos e só da própria família", () => {
  it("FFN-T06-CA-08: filho recebe 403 em GET, PUT e cópia, antes de ler o corpo", async () => {
    expect((await pedir(FILHO, "GET", "?mes=2026-12")).status).toBe(403);
    // Corpo que daria 400 se fosse lido antes do papel.
    const put = await criarApp().request(
      "/api/v1/orcamentos",
      { method: "PUT", headers: { "content-type": "text/plain" }, body: "x" },
      { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: FILHO, DB: db },
    );
    expect(put.status).toBe(403);
    const copia = await criarApp().request(
      "/api/v1/orcamentos/copia",
      { method: "POST", headers: { "content-type": "text/plain" }, body: "x" },
      { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: FILHO, DB: db },
    );
    expect(copia.status).toBe(403);
  });

  it("FFN-T06-CA-08: o orçamento de outra família nunca aparece para um adulto", async () => {
    await definir("2026-12", [{ categoriaId: "mercado-b", limiteCentavos: 777 }], ADULTO_B);
    await pagar("pb", "mercado-b", 555, "2026-12-03", "fam-b");

    expect(await ver("2026-12")).toEqual({ mes: "2026-12", itens: [] });
    expect((await ver("2026-12", ADULTO_B)).itens).toEqual([
      { categoriaId: "mercado-b", limiteCentavos: 777, consumoCentavos: 555 },
    ]);
  });
});
