/** FFN-RF-002 / FFN-ADR-011 — criar e listar lançamentos (T-003.8). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { executarSeed } from "../../../../scripts/seed";
import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const CHAVE = "01JFFNMANC0000000000000001";

let db: D1Database;
let encerrar: () => Promise<void>;
let contaId: string;
let mercado: string;
let salario: string;

async function pedir(
  caminho: string,
  opcoes: { corpo?: unknown; como?: string; chave?: string; metodo?: string } = {},
) {
  const { corpo, como = ADULTO, chave } = opcoes;
  const init: RequestInit = { method: opcoes.metodo ?? (corpo === undefined ? "GET" : "POST") };
  if (corpo !== undefined) {
    init.headers = {
      "content-type": "application/json",
      ...(chave !== undefined && { "idempotency-key": chave }),
    };
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request(`/api/v1${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

const despesa = (mudancas: Record<string, unknown> = {}) => ({
  tipo: "despesa",
  contaId,
  categoriaId: mercado,
  descricao: "Feira da semana",
  valorCentavos: 4590,
  vencimento: "2026-12-07",
  ...mudancas,
});

const criar = (mudancas: Record<string, unknown> = {}, chave?: string) =>
  pedir("/lancamentos", { corpo: despesa(mudancas), ...(chave !== undefined && { chave }) });

const listar = async (consulta = "") =>
  (await (await pedir(`/lancamentos${consulta}`)).json()) as {
    itens: Record<string, unknown>[];
    proximoCursor: string | null;
  };

const saldo = async () =>
  ((await (await pedir("/contas")).json()) as { contas: { saldoCentavos: number }[] }).contas[0]
    ?.saldoCentavos;

const auditados = async () =>
  (await db.prepare("SELECT id FROM log_auditoria WHERE entidade = 'lancamento'").all()).results
    .length;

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
    corpo: { nome: "Corrente", tipo: "corrente", saldoInicialCentavos: 100_000 },
  });
  contaId = ((await conta.json()) as { id: string }).id;
  const categorias = (await (await pedir("/categorias")).json()) as { id: string; nome: string }[];
  mercado = categorias.find((c) => c.nome === "Mercado")?.id ?? "";
  salario = categorias.find((c) => c.nome === "Salário")?.id ?? "";
});

describe("FFN-RF-002 — criar", () => {
  it("FFN-RF-002: despesa prevista não mexe no saldo", async () => {
    const resposta = await criar();

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toMatchObject({
      tipo: "despesa",
      estado: "previsto",
      descricao: "Feira da semana",
      valorCentavos: 4590,
      jurosDescontoCentavos: 0,
      vencimento: "2026-12-07",
      pagoEm: null,
      parcelamentoId: null,
      recorrenciaId: null,
    });
    expect(await saldo()).toBe(100_000);
    expect(await auditados()).toBe(1);
  });

  it("FFN-RF-002: com data de pagamento nasce paga e o saldo muda", async () => {
    await criar({ pagoEm: "2026-12-07" });
    await criar({
      tipo: "receita",
      categoriaId: salario,
      valorCentavos: 500_000,
      pagoEm: "2026-12-05",
    });

    expect(await saldo()).toBe(100_000 - 4590 + 500_000);
  });

  it("FFN-RF-002: sem descrição, vale o nome da categoria", async () => {
    for (const descricao of [undefined, "   "]) {
      expect(await (await criar({ descricao })).json()).toMatchObject({ descricao: "Mercado" });
    }
  });

  it("FFN-RF-027: grava a descrição sem acentos para a busca", async () => {
    await criar({ descricao: "Pão de AÇÚCAR" });

    expect(await db.prepare("SELECT descricao_busca FROM lancamentos").first()).toEqual({
      descricao_busca: "pao de acucar",
    });
  });

  it.each([
    ["valor zero", { valorCentavos: 0 }],
    ["valor negativo", { valorCentavos: -1 }],
    ["data impossível", { vencimento: "2026-02-30" }],
    ["pagamento fora do formato", { pagoEm: "07/12/2026" }],
    ["tipo desconhecido", { tipo: "transferencia" }],
    ["descrição longa demais", { descricao: "x".repeat(201) }],
    ["estado escolhido pelo cliente", { estado: "conciliado" }],
    ["familiaId no corpo", { familiaId: "fam-b" }],
  ])("FFN-07: recusa %s", async (_caso, mudanca) => {
    expect((await criar(mudanca)).status).toBe(400);
    expect((await listar()).itens).toEqual([]);
  });

  it.each([
    ["conta inexistente", { contaId: CHAVE }, 404, "nao_encontrado"],
    ["categoria inexistente", { categoriaId: CHAVE }, 404, "nao_encontrado"],
    ["categoria de receita em despesa", { categoriaId: "SALARIO" }, 422, "tipo_categoria"],
  ])("FFN-RF-002: %s", async (_caso, mudanca, status, codigo) => {
    const resposta = await criar(
      "categoriaId" in mudanca && mudanca.categoriaId === "SALARIO"
        ? { categoriaId: salario }
        : mudanca,
    );

    expect(resposta.status).toBe(status);
    expect(await resposta.json()).toMatchObject({ codigo });
  });

  it.each([
    ["contas", "conta_arquivada"],
    ["categorias", "categoria_arquivada"],
  ])("FFN-RF-002: %s arquivada responde 422", async (tabela, codigo) => {
    await db.prepare(`UPDATE ${tabela} SET arquivado_em = '2026-12-01'`).run();

    const resposta = await criar();

    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ codigo });
  });
});

describe("FFN-ADR-011 — repetir o envio", () => {
  it("FFN-ADR-011: não duplica, não audita e vale mesmo com a conta já arquivada", async () => {
    const primeira = await criar({ pagoEm: "2026-12-07" }, CHAVE);
    await db.prepare("UPDATE contas SET arquivado_em = '2026-12-08'").run();
    const segunda = await criar({ valorCentavos: 1 }, CHAVE);

    expect([primeira.status, segunda.status]).toEqual([201, 200]);
    expect(await segunda.json()).toMatchObject({ id: CHAVE, valorCentavos: 4590, estado: "pago" });
    expect((await listar()).itens).toHaveLength(1);
    expect(await auditados()).toBe(1);
  });
});

describe("FFN-RF-002 — listar", () => {
  it("FFN-RF-002: só o período pedido, do mais recente para o mais antigo", async () => {
    for (const vencimento of ["2026-11-30", "2026-12-01", "2026-12-31", "2027-01-01"]) {
      await criar({ vencimento });
    }

    const { itens, proximoCursor } = await listar("?de=2026-12-01&ate=2026-12-31");

    expect(itens.map((i) => i.vencimento)).toEqual(["2026-12-31", "2026-12-01"]);
    expect(proximoCursor).toBeNull();
  });

  it("FFN-RF-002: pagina de 50 em 50, sem repetir nem pular", async () => {
    // 60 lançamentos no mesmo dia: o desempate é pelo id.
    await db.batch(
      Array.from({ length: 60 }, (_, i) =>
        db
          .prepare(
            `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
             descricao_busca, valor_centavos, vencimento, criado_por, criado_em, atualizado_em)
             VALUES (?, 'fam-a', 'despesa', 'previsto', ?, ?, 'x', 'x', 1, '2026-12-07', 'u-adulto',
             '2026-12-07', '2026-12-07')`,
          )
          .bind(`01JFFNMANC00000000000001${String(i).padStart(2, "0")}`, contaId, mercado),
      ),
    );

    const primeira = await listar();
    const segunda = await listar(`?cursor=${primeira.proximoCursor}`);

    expect(primeira.itens).toHaveLength(50);
    expect(segunda.itens).toHaveLength(10);
    expect(segunda.proximoCursor).toBeNull();
    expect(new Set([...primeira.itens, ...segunda.itens].map((i) => i.id)).size).toBe(60);
  });

  it.each(["?de=ontem", "?cursor=abc", "?estado=quitado", "?valorMin=-1", "?outro=1"])(
    "FFN-07: recusa %s",
    async (consulta) => {
      expect((await pedir(`/lancamentos${consulta}`)).status).toBe(400);
    },
  );
});

describe("FFN-T09-CA-02 — filho não acessa lançamentos", () => {
  it("FFN-T09-CA-02: ler e criar respondem 403", async () => {
    const ler = await pedir("/lancamentos", { como: FILHO });
    const gravar = await pedir("/lancamentos", { como: FILHO, corpo: despesa() });

    expect([ler.status, gravar.status]).toEqual([403, 403]);
    expect(await auditados()).toBe(0);
  });
});

describe("FFN-19 — seed local", () => {
  it("FFN-19: aplica contas e lançamentos fictícios sem erro, e não duplica", async () => {
    await db.batch(
      [
        "DELETE FROM log_auditoria",
        "DELETE FROM categorias",
        "DELETE FROM contas",
        "DELETE FROM usuarios",
        "DELETE FROM familias",
      ].map((sql) => db.prepare(sql)),
    );
    let sql = "";
    executarSeed({ ambiente: "development", executar: (gerado) => (sql = gerado) });
    const comandos = sql
      .split(";\n")
      .map((c) => c.trim())
      .filter(Boolean);

    for (let vez = 0; vez < 2; vez++) {
      await db.batch(comandos.map((comando) => db.prepare(comando)));
    }

    const contar = async (tabela: string) =>
      (await db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).first<{ n: number }>())?.n;
    expect(await contar("contas")).toBe(4);
    expect(await contar("lancamentos")).toBeGreaterThanOrEqual(180);
  });
});
