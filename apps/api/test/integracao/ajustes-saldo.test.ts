/** FFN-RF-018 / FFN-T07-CA-03 a CA-08 — ajuste de saldo das reservas (B-029). */
import type { D1Database } from "@cloudflare/workers-types";
import { hojeEmSaoPaulo } from "@famfinance/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarRepositorioAjustes } from "../../src/contas/adapters/repositorio-ajustes-d1";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const OUTRA_FAMILIA = "outra@example.com";
const CHAVE = "01JFFNAJASTE00000000000001";
const HOJE = hojeEmSaoPaulo();

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(
  metodo: "GET" | "POST",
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

const ajustar = (
  conta: string,
  corpo: unknown = { novoSaldoCentavos: 1_612_000, data: HOJE },
  chave = CHAVE,
  como = ADULTO,
) => pedir("POST", `contas/${conta}/ajustes`, { corpo, chave, como });

async function saldos() {
  const corpo = (await (await pedir("GET", "contas")).json()) as {
    contas: { id: string; saldoCentavos: number }[];
    valorPoupadoMesCentavos: number;
  };
  return {
    saldos: Object.fromEntries(corpo.contas.map((c) => [c.id, c.saldoCentavos])),
    poupado: corpo.valorPoupadoMesCentavos,
  };
}

const painel = async () =>
  (await (await pedir("GET", "painel")).json()) as {
    saldoContasCentavos: number;
    previsto: unknown;
    pago: unknown;
  };

const total = async (tabela: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).first<{ n: number }>())?.n;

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
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')",
      usuario("u-adulto", "fam-a", ADULTO, "adulto"),
      usuario("u-filho", "fam-a", FILHO, "filho"),
      usuario("u-outra", "fam-b", OUTRA_FAMILIA, "adulto"),
      conta("invest", "fam-a", "investimento", 1_600_000),
      conta("cofrinho", "fam-a", "cofrinho", 200_000),
      conta("cofre", "fam-a", "cofre_fisico", 50_000),
      conta("corrente", "fam-a", "corrente", 100_000),
      conta("cartao", "fam-a", "cartao", 0),
      conta("antigo", "fam-a", "cofrinho", 10_000, "'2026-01-02'"),
      conta("alheia", "fam-b", "investimento", 5_000),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T07-CA-03/CA-04 — rendimento e queda como ajuste", () => {
  it("FFN-T07-CA-03: rendimento de R$ 120 vira ajuste e o saldo sobe", async () => {
    const resposta = await ajustar("invest");

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({
      id: CHAVE,
      contaId: "invest",
      data: HOJE,
      novoSaldoCentavos: 1_612_000,
      rendimentoCentavos: 12_000,
    });
    expect((await saldos()).saldos.invest).toBe(1_612_000);
    expect(await total("lancamentos")).toBe(0);
  });

  it("FFN-T07-CA-04: queda de valor é rendimento negativo e o saldo cai", async () => {
    const resposta = await ajustar("invest", { novoSaldoCentavos: 1_590_000, data: HOJE });

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toMatchObject({ rendimentoCentavos: -10_000 });
    expect((await saldos()).saldos.invest).toBe(1_590_000);
  });

  it("FFN-T07-CA-03: o segundo ajuste parte do saldo já ajustado", async () => {
    await ajustar("invest");
    const resposta = await ajustar(
      "invest",
      { novoSaldoCentavos: 1_620_000, data: HOJE },
      "01JFFNAJASTE00000000000002",
    );

    expect(await resposta.json()).toMatchObject({ rendimentoCentavos: 8_000 });
    expect((await saldos()).saldos.invest).toBe(1_620_000);
  });

  it("FFN-T07-CA-03: o reenvio do mesmo id responde 200 sem segundo rendimento", async () => {
    await ajustar("invest");
    const reenvio = await ajustar("invest");

    expect(reenvio.status).toBe(200);
    expect(await total("ajustes_saldo")).toBe(1);
    expect((await saldos()).saldos.invest).toBe(1_612_000);
    const acoes = await db
      .prepare("SELECT acao FROM log_auditoria WHERE entidade = 'ajuste_saldo'")
      .all<{ acao: string }>();
    expect(acoes.results.map((a) => a.acao)).toEqual(["criar"]);
  });

  it("FFN-T07-CA-03: a mesma chave para outra conta é recusada com 409, sem ajustar nenhuma", async () => {
    await ajustar("invest");
    const outra = await ajustar("cofrinho");

    expect(outra.status).toBe(409);
    expect(await total("ajustes_saldo")).toBe(1);
    expect((await saldos()).saldos.cofrinho).toBe(200_000);
  });
});

describe("FFN-T07-CA-05 — o ajuste muda o saldo, não o resto", () => {
  it("FFN-T07-CA-05: saldo e patrimônio sobem R$ 120; receitas, despesas e poupado iguais", async () => {
    const antes = await painel();
    const poupadoAntes = (await saldos()).poupado;

    await ajustar("invest");

    const depois = await painel();
    expect(depois.saldoContasCentavos).toBe(antes.saldoContasCentavos + 12_000);
    expect(depois.previsto).toEqual(antes.previsto);
    expect(depois.pago).toEqual(antes.pago);
    expect((await saldos()).poupado).toBe(poupadoAntes);
  });
});

describe("FFN-T07-CA-06 — só reserva ativa", () => {
  it.each(["corrente", "cartao", "antigo"])(
    "FFN-T07-CA-06: %s responde 422 e nada é gravado",
    async (conta) => {
      const resposta = await ajustar(conta, { novoSaldoCentavos: 777, data: HOJE });

      expect(resposta.status).toBe(422);
      expect(await total("ajustes_saldo")).toBe(0);
    },
  );

  it.each(["cofrinho", "cofre"])("FFN-T07-CA-06: %s ativo aceita o ajuste", async (conta) => {
    expect((await ajustar(conta, { novoSaldoCentavos: 777_000, data: HOJE })).status).toBe(201);
  });
});

describe("FFN-T07-CA-07 — validação", () => {
  it.each([
    ["saldo negativo", { novoSaldoCentavos: -1, data: HOJE }],
    ["data futura", { novoSaldoCentavos: 1_700_000, data: "2999-01-01" }],
    ["saldo igual ao atual", { novoSaldoCentavos: 1_600_000, data: HOJE }],
  ])("FFN-T07-CA-07: %s responde 422 e nada é gravado", async (_nome, corpo) => {
    const resposta = await ajustar("invest", corpo);

    expect(resposta.status).toBe(422);
    expect(await total("ajustes_saldo")).toBe(0);
  });

  it.each([
    ["campo extra", { novoSaldoCentavos: 1, data: HOJE, rendimentoCentavos: 5 }],
    ["valor fracionado", { novoSaldoCentavos: 1.5, data: HOJE }],
    ["data inválida", { novoSaldoCentavos: 1, data: "ontem" }],
  ])("FFN-T07-CA-07: corpo com %s responde 400", async (_nome, corpo) => {
    expect((await ajustar("invest", corpo)).status).toBe(400);
  });
});

describe("FFN-T07-CA-08 — papéis e família", () => {
  it("FFN-T07-CA-08: filho recebe 403 mesmo com corpo ilegível", async () => {
    const resposta = await pedir("POST", "contas/invest/ajustes", {
      corpo: { lixo: true },
      chave: CHAVE,
      como: FILHO,
    });

    expect(resposta.status).toBe(403);
    expect(await total("ajustes_saldo")).toBe(0);
  });

  it("FFN-T07-CA-08: conta de outra família responde 404", async () => {
    const resposta = await ajustar("alheia", { novoSaldoCentavos: 9_000, data: HOJE });

    expect(resposta.status).toBe(404);
    expect(await total("ajustes_saldo")).toBe(0);
  });

  it("FFN-T07-CA-08: o ajuste de uma família não aparece no saldo de outra", async () => {
    await ajustar("invest");
    const corpo = (await (await pedir("GET", "contas", { como: OUTRA_FAMILIA })).json()) as {
      contas: { id: string; saldoCentavos: number }[];
    };

    expect(corpo.contas).toEqual([expect.objectContaining({ id: "alheia", saldoCentavos: 5_000 })]);
  });
});

describe("FFN-T07-CA-03 — trava contra ajustes simultâneos (intercalação 1)", () => {
  it("FFN-T07-CA-03: segunda gravação com a contagem já vencida é recusada", async () => {
    const repositorio = criarRepositorioAjustes(db);
    const ajuste = (id: string, novo: number) => ({
      id,
      contaId: "invest",
      data: HOJE,
      novoSaldoCentavos: novo,
      rendimentoCentavos: novo - 1_600_000,
    });

    // A e B leram a conta sem ajustes (contagem 0); A grava primeiro.
    expect(await repositorio.criar("fam-a", ajuste("a", 1_620_000), "u-adulto", 0)).toBe(true);
    expect(await repositorio.criar("fam-a", ajuste("b", 1_630_000), "u-adulto", 0)).toBe(false);

    expect(await repositorio.contar("fam-a", "invest")).toBe(1);
    expect(await repositorio.buscar("fam-a", "b")).toBeUndefined();
    expect((await saldos()).saldos.invest).toBe(1_620_000);
  });

  it("FFN-T07-CA-03: o ajuste de outra família não é visível nem conta na trava", async () => {
    const repositorio = criarRepositorioAjustes(db);
    await repositorio.criar(
      "fam-a",
      { id: "a", contaId: "invest", data: HOJE, novoSaldoCentavos: 1, rendimentoCentavos: 1 },
      "u-adulto",
      0,
    );

    expect(await repositorio.buscar("fam-b", "a")).toBeUndefined();
    expect(await repositorio.contar("fam-b", "invest")).toBe(0);
  });
});
