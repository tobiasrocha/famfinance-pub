/** FFN-RF-001 / FFN-T07-CA-01 — contas. */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";
const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const CHAVE = "01JFFNC0NTA000000000000001";

const CORRENTE = {
  nome: "Conta Itaú",
  tipo: "corrente",
  banco: "itau",
  finalConta: "1234",
  saldoInicialCentavos: 150_000,
};

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(
  como: string,
  metodo: "GET" | "POST" | "PATCH",
  caminho: string,
  corpo?: unknown,
  cabecalhos: Record<string, string> = {},
): Promise<Response> {
  const init: RequestInit = { method: metodo, headers: cabecalhos };
  if (corpo !== undefined) {
    init.headers = { "content-type": "application/json", ...cabecalhos };
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request(`/api/v1/contas${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

const criar = (corpo: unknown = CORRENTE, chave?: string, como = ADMIN) =>
  pedir(como, "POST", "", corpo, chave === undefined ? {} : { "idempotency-key": chave });

const listar = async (consulta = "") =>
  (await (await pedir(ADULTO, "GET", consulta)).json()) as {
    contas: Record<string, unknown>[];
    valorPoupadoMesCentavos: number;
  };

const auditoria = async () =>
  (await db.prepare("SELECT acao FROM log_auditoria WHERE entidade = 'conta' ORDER BY id").all())
    .results;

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
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-admin", ADMIN, "administrador"),
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T07-CA-01 — cadastrar e listar", () => {
  it("FFN-T07-CA-01: a conta aparece na lista com o saldo inicial", async () => {
    const resposta = await criar();

    expect(resposta.status).toBe(201);
    const conta = await resposta.json();
    expect(conta).toMatchObject({ ...CORRENTE, saldoCentavos: 150_000, arquivadaEm: null });
    expect(await listar()).toEqual({ contas: [conta], valorPoupadoMesCentavos: 0 });
    expect(await auditoria()).toEqual([{ acao: "criar" }]);
  });

  it.each(["corrente", "cartao", "investimento", "cofrinho", "cofre_fisico"])(
    "FFN-RF-001: aceita o tipo %s, sem banco nem final",
    async (tipo) => {
      const resposta = await criar({ nome: "Conta", tipo, saldoInicialCentavos: 0 });

      expect(resposta.status).toBe(201);
      expect(await resposta.json()).toMatchObject({ tipo, banco: null, finalConta: null });
    },
  );

  it("FFN-RF-001: cartão pode começar devendo", async () => {
    const resposta = await criar({ nome: "Cartão", tipo: "cartao", saldoInicialCentavos: -32_050 });

    expect(await resposta.json()).toMatchObject({ saldoCentavos: -32_050 });
  });

  it.each([
    ["número completo da conta", { finalConta: "123456" }],
    ["final com letras", { finalConta: "12a4" }],
    ["valor com centavos quebrados", { saldoInicialCentavos: 10.5 }],
    ["tipo desconhecido", { tipo: "poupanca" }],
    ["banco desconhecido", { banco: "outro" }],
    ["nome vazio", { nome: "   " }],
    ["familiaId no corpo", { familiaId: "fam-b" }],
  ])("FFN-07: recusa %s sem gravar", async (_caso, mudanca) => {
    const resposta = await criar({ ...CORRENTE, ...mudanca });

    expect(resposta.status).toBe(400);
    expect((await listar()).contas).toEqual([]);
  });
});

describe("FFN-ADR-011 — repetir o envio", () => {
  it("FFN-ADR-011: a chave vira o id e a repetição não duplica nem audita", async () => {
    const primeira = await criar(CORRENTE, CHAVE);
    const segunda = await criar({ ...CORRENTE, nome: "Outro nome" }, CHAVE);

    expect([primeira.status, segunda.status]).toEqual([201, 200]);
    expect(await segunda.json()).toMatchObject({ id: CHAVE, nome: CORRENTE.nome });
    expect((await listar()).contas).toHaveLength(1);
    expect(await auditoria()).toHaveLength(1);
  });

  it("FFN-ADR-011: chave que não é ULID responde 400", async () => {
    expect((await criar(CORRENTE, "abc")).status).toBe(400);
  });
});

describe("FFN-RF-001 — editar e arquivar", () => {
  it("FFN-RF-001: edita os campos e registra antes e depois", async () => {
    await criar(CORRENTE, CHAVE);

    const resposta = await pedir(ADULTO, "PATCH", `/${CHAVE}`, {
      nome: "Itaú da casa",
      finalConta: null,
      saldoInicialCentavos: 200,
    });

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({
      nome: "Itaú da casa",
      banco: "itau",
      finalConta: null,
      saldoCentavos: 200,
    });
    expect(await auditoria()).toEqual([{ acao: "criar" }, { acao: "alterar" }]);
  });

  it("FFN-RF-001: arquivada sai da lista, volta com arquivadas=true e pode ser reativada", async () => {
    await criar(CORRENTE, CHAVE);

    await pedir(ADMIN, "PATCH", `/${CHAVE}`, { arquivada: true });
    expect((await listar()).contas).toEqual([]);
    expect((await listar("?arquivadas=true")).contas).toMatchObject([
      { id: CHAVE, arquivadaEm: expect.any(String) as unknown },
    ]);

    await pedir(ADMIN, "PATCH", `/${CHAVE}`, { arquivada: false });
    expect((await listar()).contas).toMatchObject([{ id: CHAVE, arquivadaEm: null }]);
  });

  it.each([
    ["mudar o tipo", { tipo: "cartao" }],
    ["corpo vazio", {}],
  ])("FFN-RF-001: recusa %s", async (_caso, corpo) => {
    await criar(CORRENTE, CHAVE);

    expect((await pedir(ADMIN, "PATCH", `/${CHAVE}`, corpo)).status).toBe(400);
  });

  it("FFN-RF-001: conta inexistente responde 404", async () => {
    expect((await pedir(ADMIN, "PATCH", `/${CHAVE}`, { nome: "X" })).status).toBe(404);
  });
});

describe("FFN-T09-CA-02 — filho não acessa contas", () => {
  it.each([
    ["GET", "", undefined],
    ["POST", "", CORRENTE],
    ["PATCH", `/${CHAVE}`, { nome: "X" }],
  ] as const)("FFN-T09-CA-02: %s /contas%s responde 403", async (metodo, caminho, corpo) => {
    await criar(CORRENTE, CHAVE);

    expect((await pedir(FILHO, metodo, caminho, corpo)).status).toBe(403);
    expect(await auditoria()).toHaveLength(1);
  });
});
