/** FFN-RF-027 / FFN-T03-CA-05 — busca e filtros (T-003.25). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

const ambiente = () => ({ ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ADULTO, DB: db });

async function achar(consulta: string): Promise<string[]> {
  const resposta = await criarApp().request(`/api/v1/lancamentos?${consulta}`, {}, ambiente());
  const { itens } = (await resposta.json()) as { itens: { descricao: string }[] };
  return itens.map((item) => item.descricao).sort();
}

async function lancar(dados: Record<string, unknown>) {
  const resposta = await criarApp().request(
    "/api/v1/lancamentos",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tipo: "despesa",
        contaId: "c1",
        categoriaId: "alim",
        valorCentavos: 1000,
        vencimento: "2026-12-10",
        ...dados,
      }),
    },
    ambiente(),
  );
  expect(resposta.status).toBe(201);
}

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
  const conta = (id: string) =>
    `INSERT INTO contas VALUES ('${id}', 'fam-a', '${id}', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')`;
  const categoria = (id: string, pai: string) =>
    `INSERT INTO categorias VALUES ('${id}', 'fam-a', '${id}', ${pai}, 'despesa', NULL)`;
  await db.batch(
    [
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      `INSERT INTO usuarios VALUES ('u', 'fam-a', 'u', '${ADULTO}', 'adulto', 1, '2026-01-01')`,
      conta("c1"),
      conta("c2"),
      categoria("alim", "NULL"),
      categoria("padaria", "'alim'"),
      categoria("casa", "NULL"),
    ].map((sql) => db.prepare(sql)),
  );
  await lancar({ descricao: "Padaria São João", categoriaId: "padaria" });
  await lancar({ descricao: "Mercado", valorCentavos: 5000, contaId: "c2" });
  await lancar({ descricao: "Padaria da obra", categoriaId: "casa" });
  await lancar({ descricao: "Padaria de novembro", vencimento: "2026-11-10" });
  await lancar({ descricao: "100% suco", pagoEm: "2026-12-10" });
}, 120_000);

afterAll(async () => {
  await encerrar();
});

const DEZEMBRO = "de=2026-12-01&ate=2026-12-31";

describe("FFN-RF-027 — busca e filtros", () => {
  it("FFN-T03-CA-05: descrição, categoria e período juntos", async () => {
    expect(await achar(`${DEZEMBRO}&q=padaria&categoriaId=alim`)).toEqual(["Padaria São João"]);
  });

  it("FFN-RF-027: ignora acentos e maiúsculas", async () => {
    expect(await achar("q=SAO%20joao")).toEqual(["Padaria São João"]);
  });

  it("FFN-RF-027: o que se digita é texto, não curinga", async () => {
    expect(await achar("q=%25")).toEqual(["100% suco"]);
    expect(await achar("q=_")).toEqual([]);
  });

  it.each([
    ["contaId=c2", ["Mercado"]],
    ["valorMin=5000", ["Mercado"]],
    [`valorMax=1000&q=obra`, ["Padaria da obra"]],
    ["estado=pago", ["100% suco"]],
    ["tipo=receita", []],
    ["categoriaId=nao-existe", []],
  ])("FFN-RF-027: filtra por %s", async (consulta, esperado) => {
    expect(await achar(consulta)).toEqual(esperado);
  });
});
