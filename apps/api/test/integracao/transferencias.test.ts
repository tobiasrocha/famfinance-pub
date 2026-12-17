/** FFN-RF-007 / FFN-RN-003 / FFN-T07-CA-02 — transferências (T-003.21). */
import type { D1Database } from "@cloudflare/workers-types";
import { hojeEmSaoPaulo } from "@famfinance/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { tipoDaTransferencia } from "../../src/contas/domain/transferencia";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const CHAVE = "01JFFNTRANSF00000000000001";
const HOJE = hojeEmSaoPaulo();

const APORTE = {
  contaOrigemId: "nubank",
  contaDestinoId: "cofrinho",
  valorCentavos: 50_000,
  data: HOJE,
};

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(
  metodo: "GET" | "POST" | "DELETE",
  caminho: string,
  { corpo, chave, como = ADULTO }: { corpo?: unknown; chave?: string; como?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  const init: RequestInit = { method: metodo, headers };
  if (chave !== undefined) headers["idempotency-key"] = chave;
  if (corpo !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request(`/api/v1/${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

const transferir = (corpo: unknown = APORTE, chave = CHAVE) =>
  pedir("POST", "transferencias", { corpo, chave });

async function contas() {
  const corpo = (await (await pedir("GET", "contas")).json()) as {
    contas: { id: string; saldoCentavos: number }[];
    valorPoupadoMesCentavos: number;
  };
  return {
    saldos: Object.fromEntries(corpo.contas.map((c) => [c.id, c.saldoCentavos])),
    poupado: corpo.valorPoupadoMesCentavos,
  };
}

const auditoria = async () =>
  (
    await db
      .prepare("SELECT acao FROM log_auditoria WHERE entidade = 'transferencia' ORDER BY id")
      .all<{ acao: string }>()
  ).results.map((linha) => linha.acao);

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  const conta = (id: string, tipo: string, saldo: number, arquivada = "NULL") =>
    `INSERT INTO contas VALUES ('${id}', 'fam-a', '${id}', '${tipo}', NULL, NULL, ${saldo}, ${arquivada}, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM transferencias",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
      conta("nubank", "corrente", 342_000),
      conta("cofrinho", "cofrinho", 200_000),
      conta("antiga", "corrente", 0, "'2026-01-02'"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-RN-003 — tipo definido pelo servidor", () => {
  it.each([
    ["corrente", "corrente", "comum"],
    ["corrente", "cofrinho", "aporte_reserva"],
    ["cofre_fisico", "corrente", "resgate_reserva"],
    ["investimento", "cofrinho", "comum"],
    ["corrente", "cartao", "pagamento_fatura"],
    ["investimento", "cartao", "pagamento_fatura"],
  ] as const)("FFN-RN-003: de %s para %s é %s", (origem, destino, tipo) => {
    expect(tipoDaTransferencia(origem, destino)).toBe(tipo);
  });
});

describe("FFN-RF-007 — registrar e cancelar", () => {
  it("FFN-T07-CA-02: muda os saldos e o poupado, sem virar despesa", async () => {
    const resposta = await transferir();

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({
      id: CHAVE,
      ...APORTE,
      tipo: "aporte_reserva",
      canceladaEm: null,
    });
    expect(await contas()).toEqual({
      saldos: { nubank: 292_000, cofrinho: 250_000 },
      poupado: 50_000,
    });
    expect(await (await pedir("GET", "painel")).json()).toMatchObject({
      saldoContasCentavos: 542_000,
      pago: { receitasCentavos: 0, despesasCentavos: 0 },
      previsto: { receitasCentavos: 0, despesasCentavos: 0 },
    });
    expect(await auditoria()).toEqual(["criar"]);
  });

  it("FFN-RN-003: o resgate diminui o poupado do mês", async () => {
    await transferir();
    await transferir(
      { contaOrigemId: "cofrinho", contaDestinoId: "nubank", valorCentavos: 20_000, data: HOJE },
      "01JFFNTRANSF00000000000002",
    );

    expect((await contas()).poupado).toBe(30_000);
  });

  it("FFN-ADR-011: repetir a chave não duplica nem audita", async () => {
    await transferir();

    expect((await transferir()).status).toBe(200);
    expect((await contas()).saldos["nubank"]).toBe(292_000);
    expect(await auditoria()).toEqual(["criar"]);
  });

  it("FFN-RF-007: cancelar devolve os saldos, uma vez só", async () => {
    await transferir();

    for (let vez = 0; vez < 2; vez++) {
      const resposta = await pedir("DELETE", `transferencias/${CHAVE}`);
      expect(resposta.status).toBe(200);
      expect(await resposta.json()).toMatchObject({ canceladaEm: expect.any(String) as unknown });
    }

    expect(await contas()).toEqual({
      saldos: { nubank: 342_000, cofrinho: 200_000 },
      poupado: 0,
    });
    expect(await auditoria()).toEqual(["criar", "cancelar"]);
  });

  it("FFN-RF-007: lista só o mês pedido", async () => {
    await transferir({ ...APORTE, data: "2026-02-28" });

    const doMes = async (mes: string) =>
      (await (await pedir("GET", `transferencias?mes=${mes}`)).json()) as { id: string }[];

    expect((await doMes("2026-02")).map((t) => t.id)).toEqual([CHAVE]);
    expect(await doMes("2026-03")).toEqual([]);
    expect((await pedir("GET", "transferencias?mes=2026-13")).status).toBe(400);
  });

  it.each([
    [{ contaDestinoId: "nubank" }, 422, "contas_iguais"],
    [{ contaDestinoId: "antiga" }, 422, "conta_arquivada"],
    [{ contaOrigemId: "nao-existe" }, 404, "nao_encontrado"],
    [{ valorCentavos: 0 }, 400, "validacao"],
    [{ data: "2026-02-30" }, 400, "validacao"],
    [{ tipo: "comum" }, 400, "validacao"],
  ])("FFN-RF-007: recusa %o", async (mudanca, status, codigo) => {
    const resposta = await transferir({ ...APORTE, ...mudanca });

    expect(resposta.status).toBe(status);
    expect(await resposta.json()).toMatchObject({ codigo });
    expect(await auditoria()).toEqual([]);
  });

  it("FFN-08: filho não vê nem transfere", async () => {
    const como = FILHO;

    expect((await pedir("GET", "transferencias", { como })).status).toBe(403);
    expect((await pedir("POST", "transferencias", { como, corpo: APORTE })).status).toBe(403);
    expect((await pedir("DELETE", `transferencias/${CHAVE}`, { como })).status).toBe(403);
  });
});
