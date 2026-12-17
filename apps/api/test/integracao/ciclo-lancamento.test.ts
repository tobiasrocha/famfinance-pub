/** FFN-RF-004 / FFN-T03-CA-01 — pagar, desfazer, editar e cancelar (T-003.12). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const OUTRO = "outro@example.com";
const FILHO = "filho@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;
let contaId: string;
let reserva: string;
let escola: string;
let mercado: string;
let salario: string;
let id: string;

interface Opcoes {
  metodo?: "GET" | "POST" | "PATCH" | "DELETE";
  corpo?: unknown;
  como?: string;
}

async function pedir(caminho: string, { metodo, corpo, como = ADULTO }: Opcoes = {}) {
  const init: RequestInit = { method: metodo ?? (corpo === undefined ? "GET" : "POST") };
  if (corpo !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request(`/api/v1${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

const json = async <T = Record<string, unknown>>(resposta: Response) =>
  (await resposta.json()) as T;

const pagar = (corpo: unknown = { pagoEm: "2026-03-08" }, alvo = id) =>
  pedir(`/lancamentos/${alvo}/pagamento`, { corpo });
const desfazer = () => pedir(`/lancamentos/${id}/pagamento`, { metodo: "DELETE" });
const alterar = (corpo: unknown) => pedir(`/lancamentos/${id}`, { metodo: "PATCH", corpo });

const saldo = async (conta = contaId) =>
  (
    await json<{ contas: { id: string; saldoCentavos: number }[] }>(await pedir("/contas"))
  ).contas.find((c) => c.id === conta)?.saldoCentavos;

const historico = async () =>
  (
    await db
      .prepare(
        "SELECT acao FROM log_auditoria WHERE entidade = 'lancamento' AND acao <> 'criar' ORDER BY id",
      )
      .all<{ acao: string }>()
  ).results.map((linha) => linha.acao);

const falha = async (resposta: Response) => [resposta.status, (await json(resposta)).codigo];

const novaConta = async (nome: string, saldoInicialCentavos: number) =>
  (
    await json<{ id: string }>(
      await pedir("/contas", { corpo: { nome, tipo: "corrente", saldoInicialCentavos } }),
    )
  ).id;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (idUsuario: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${idUsuario}', 'fam-a', '${idUsuario}', '${email}', '${papel}', 1, '2026-01-01')`;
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
      usuario("u-outro", OUTRO, "administrador"),
      usuario("u-filho", FILHO, "filho"),
    ].map((sql) => db.prepare(sql)),
  );
  contaId = await novaConta("Corrente", 500_000);
  reserva = await novaConta("Reserva", 0);
  const categorias = await json<{ id: string; nome: string }[]>(await pedir("/categorias"));
  const categoria = (nome: string) => categorias.find((c) => c.nome === nome)?.id ?? "";
  escola = categoria("Escola e faculdade");
  mercado = categoria("Mercado");
  salario = categoria("Salário");
  const criado = await pedir("/lancamentos", {
    corpo: {
      tipo: "despesa",
      contaId,
      categoriaId: escola,
      descricao: "Escola",
      valorCentavos: 120_000,
      vencimento: "2026-03-10",
    },
  });
  id = (await json<{ id: string }>(criado)).id;
});

describe("FFN-T03-CA-01 — pagamento", () => {
  it("FFN-T03-CA-01: do previsto ao pago, com o saldo atualizado", async () => {
    const resposta = await pagar();

    expect(resposta.status).toBe(200);
    expect(await json(resposta)).toMatchObject({
      estado: "pago",
      pagoEm: "2026-03-08",
      jurosDescontoCentavos: 0,
    });
    expect(await saldo()).toBe(380_000);
    expect(await historico()).toEqual(["pagar"]);
  });

  it.each([
    [123_000, 3_000, 377_000],
    [118_000, -2_000, 382_000],
  ])("FFN-RF-004: pagar %i vira juros ou desconto", async (valorPago, juros, esperado) => {
    const resposta = await pagar({ pagoEm: "2026-03-12", valorPagoCentavos: valorPago });

    expect(await json(resposta)).toMatchObject({
      valorCentavos: 120_000,
      jurosDescontoCentavos: juros,
    });
    expect(await saldo()).toBe(esperado);
  });

  it("FFN-RF-004: pagar por outra conta move o lançamento para ela", async () => {
    const resposta = await pagar({ pagoEm: "2026-03-08", contaId: reserva });

    expect(await json(resposta)).toMatchObject({ contaId: reserva });
    expect(await saldo()).toBe(500_000);
    expect(await saldo(reserva)).toBe(-120_000);
  });

  it("FFN-ADR-011: repetir o mesmo pagamento não muda nem audita", async () => {
    await pagar({ pagoEm: "2026-03-08", valorPagoCentavos: 121_000 });

    for (const corpo of [
      { pagoEm: "2026-03-08" },
      { pagoEm: "2026-03-08", valorPagoCentavos: 121_000, contaId },
    ]) {
      expect((await pagar(corpo)).status).toBe(200);
    }
    for (const corpo of [
      { pagoEm: "2026-03-09" },
      { pagoEm: "2026-03-08", valorPagoCentavos: 1 },
      { pagoEm: "2026-03-08", contaId: reserva },
    ]) {
      expect(await falha(await pagar(corpo))).toEqual([409, "estado"]);
    }
    expect(await historico()).toEqual(["pagar"]);
    expect(await saldo()).toBe(379_000);
  });

  it("FFN-RF-004: desfazer volta a previsto e limpa os juros", async () => {
    await pagar({ pagoEm: "2026-03-08", valorPagoCentavos: 125_000 });

    const resposta = await desfazer();

    expect(resposta.status).toBe(200);
    expect(await json(resposta)).toMatchObject({
      estado: "previsto",
      pagoEm: null,
      jurosDescontoCentavos: 0,
    });
    expect(await saldo()).toBe(500_000);
    expect((await desfazer()).status).toBe(200);
    expect(await historico()).toEqual(["pagar", "desfazer_pagamento"]);
  });

  it("FFN-RF-004: conta arquivada não recebe pagamento", async () => {
    await pedir(`/contas/${contaId}`, { metodo: "PATCH", corpo: { arquivada: true } });

    expect(await falha(await pagar())).toEqual([422, "conta_arquivada"]);
    expect((await pagar({ pagoEm: "2026-03-08", contaId: reserva })).status).toBe(200);
  });

  it.each([
    {},
    { pagoEm: "2026-02-30" },
    { pagoEm: "2026-03-08", valorPagoCentavos: 0 },
    { pagoEm: "2026-03-08", estado: "pago" },
  ])("FFN-RF-004: pagamento inválido %j dá 400", async (corpo) => {
    expect((await pagar(corpo)).status).toBe(400);
  });
});

describe("FFN-RF-004 — editar", () => {
  it("FFN-T10-CA-06: o histórico mostra quem alterou, quando e o que mudou", async () => {
    const resposta = await alterar({ valorCentavos: 130_000, categoriaId: mercado });

    expect(resposta.status).toBe(200);
    expect(await json(resposta)).toMatchObject({
      descricao: "Escola",
      valorCentavos: 130_000,
      categoriaId: mercado,
    });
    const historicoDaFamilia = await json<Record<string, unknown>[]>(
      await pedir("/auditoria", { como: OUTRO }),
    );
    expect(JSON.stringify(historicoDaFamilia)).toContain("alterar");
    const linha = await db
      .prepare("SELECT * FROM log_auditoria WHERE acao = 'alterar' AND entidade = 'lancamento'")
      .first<Record<string, string>>();
    expect(linha).toMatchObject({ usuario_id: "u-adulto", entidade_id: id });
    expect(linha?.antes_json).toContain("120000");
    expect(linha?.depois_json).toContain("130000");
  });

  it("FFN-RF-004: descrição apagada vira o nome da categoria e a busca acompanha", async () => {
    await alterar({ descricao: "", categoriaId: mercado });

    const linha = await db
      .prepare("SELECT descricao, descricao_busca FROM lancamentos WHERE id = ?")
      .bind(id)
      .first();
    expect(linha).toEqual({ descricao: "Mercado", descricao_busca: "mercado" });
  });

  it("FFN-RF-004: alterar um pago corrige o saldo", async () => {
    await pagar();

    await alterar({ valorCentavos: 100_000, contaId: reserva });

    expect(await saldo()).toBe(500_000);
    expect(await saldo(reserva)).toBe(-100_000);
  });

  it("FFN-RF-004: pago com juros ou desconto não muda de valor sem desfazer", async () => {
    await pagar({ pagoEm: "2026-03-08", valorPagoCentavos: 100_000 });

    expect(await falha(await alterar({ valorCentavos: 100_000 }))).toEqual([422, "regra"]);
    expect((await alterar({ descricao: "Escola março" })).status).toBe(200);
    expect(await saldo()).toBe(400_000);
  });

  it("FFN-RF-004: categoria de outro tipo, arquivada ou inexistente é recusada", async () => {
    expect(await falha(await alterar({ categoriaId: salario }))).toEqual([422, "tipo_categoria"]);
    expect((await alterar({ contaId: "01JFFNC0NTAINEXISTENTE0001" })).status).toBe(404);
    await db
      .prepare("UPDATE categorias SET arquivado_em = '2026-01-01' WHERE id = ?")
      .bind(mercado)
      .run();
    expect(await falha(await alterar({ categoriaId: mercado }))).toEqual([
      422,
      "categoria_arquivada",
    ]);
  });

  it("FFN-RF-004: a conta arquivada que já era do lançamento não trava a edição", async () => {
    await pedir(`/contas/${contaId}`, { metodo: "PATCH", corpo: { arquivada: true } });

    expect((await alterar({ descricao: "Escola março", contaId })).status).toBe(200);
  });

  it.each([
    {},
    { tipo: "receita" },
    { valorCentavos: -1 },
    { estado: "pago" },
    { estado: "cancelado", descricao: "x" },
  ])("FFN-RF-004: alteração inválida %j dá 400", async (corpo) => {
    expect((await alterar(corpo)).status).toBe(400);
    expect(await historico()).toEqual([]);
  });
});

describe("FFN-RF-004 — cancelar", () => {
  it("FFN-RF-004: cancela um previsto, reativa e repete sem auditar", async () => {
    for (const estado of ["cancelado", "cancelado", "previsto", "previsto"]) {
      const resposta = await alterar({ estado });
      expect(resposta.status).toBe(200);
      expect(await json(resposta)).toMatchObject({ estado });
    }
    expect(await historico()).toEqual(["cancelar", "alterar"]);
  });

  it("FFN-RF-004: transições inválidas dão 409", async () => {
    await pagar();
    for (const estado of ["cancelado", "previsto"]) {
      expect(await falha(await alterar({ estado }))).toEqual([409, "estado"]);
    }
    await desfazer();
    await alterar({ estado: "cancelado" });

    expect(await falha(await pagar())).toEqual([409, "estado"]);
    expect(await falha(await desfazer())).toEqual([409, "estado"]);
    expect(await falha(await alterar({ valorCentavos: 1 }))).toEqual([409, "estado"]);
  });

  it("FFN-RF-004: conciliado é final", async () => {
    await db.prepare("UPDATE lancamentos SET estado = 'conciliado'").run();

    for (const resposta of [
      await pagar(),
      await desfazer(),
      await alterar({ estado: "cancelado" }),
      await alterar({ descricao: "x" }),
    ]) {
      expect(await falha(resposta)).toEqual([409, "estado"]);
    }
  });
});

describe("FFN-T09-CA-02 — quem não pode", () => {
  it("FFN-T09-CA-02: filho recebe 403 e id desconhecido, 404", async () => {
    for (const [caminho, metodo, corpo] of [
      [`/lancamentos/${id}`, "PATCH", { estado: "cancelado" }],
      [`/lancamentos/${id}/pagamento`, "POST", { pagoEm: "2026-03-08" }],
      [`/lancamentos/${id}/pagamento`, "DELETE", undefined],
    ] as const) {
      expect((await pedir(caminho, { metodo, corpo, como: FILHO })).status).toBe(403);
      const outro = caminho.replace(id, "01JFFNLANCINEXISTENTE00001");
      expect((await pedir(outro, { metodo, corpo })).status).toBe(404);
    }
    expect(await historico()).toEqual([]);
  });
});
