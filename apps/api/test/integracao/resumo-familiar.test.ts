/** FFN-T09-CA-01 a CA-07 — GET /api/v1/resumo-familiar (B-033.3). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarResumoLancamentos } from "../../src/lancamentos/index";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";
const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (
  como = FILHO,
  caminho = "/api/v1/resumo-familiar",
  metodo = "GET",
  corpo?: unknown,
) =>
  criarApp().request(
    caminho,
    {
      method: metodo,
      ...(corpo !== undefined && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corpo),
      }),
    },
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );

interface Resumo {
  mes: string;
  valorPoupadoCentavos: number;
  percentual: number | null;
  metaPoupancaPercentual: number | null;
  metas: { nome: string; progressoPercentual: number; atingida: boolean }[];
  dica: string;
}

const resumo = async (como = FILHO) => {
  const resposta = await pedir(como);
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as Resumo;
};

const sql = (texto: string) => db.prepare(texto);
const conta = (id: string, familia: string, nome: string, tipo: string, saldo: number) =>
  sql(
    `INSERT INTO contas VALUES ('${id}', '${familia}', '${nome}', '${tipo}', NULL, NULL, ${saldo}, NULL, '2026-01-01')`,
  );
const meta = (
  id: string,
  familia: string,
  nome: string,
  visivel: 0 | 1,
  arquivadaEm: string | null = null,
) =>
  sql(
    `INSERT INTO metas VALUES ('${id}', '${familia}', '${nome}', '${familia}-cofre', 800000, NULL,
       '2026-01-01', ${visivel}, ${arquivadaEm === null ? "NULL" : `'${arquivadaEm}'`})`,
  );
const transferencia = (id: string, tipo: string, valor: number, data: string) =>
  sql(
    `INSERT INTO transferencias VALUES ('${id}', 'fam-a', 'fam-a-corrente', 'fam-a-cofre', ${valor},
       '${data}', '${tipo}', '2026-01-01', NULL)`,
  ).run();
const receitaPaga = (id: string, valor: number, pagoEm: string) =>
  sql(
    `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, descricao, descricao_busca,
       valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por, criado_em, atualizado_em)
     VALUES ('${id}', 'fam-a', 'receita', 'pago', 'fam-a-corrente', 'Salário', 'salario', ${valor}, 0,
       '${pagoEm}', '${pagoEm}', 'u-adulto', '2026-01-01', '2026-01-01')`,
  ).run();

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T15:00:00.000Z"));
  const usuario = (id: string, email: string, papel: string) =>
    sql(
      `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`,
    );
  await db.batch([
    sql("DELETE FROM log_auditoria"),
    sql("DELETE FROM metas"),
    sql("DELETE FROM orcamentos"),
    sql("DELETE FROM transferencias"),
    sql("DELETE FROM lancamentos"),
    sql("DELETE FROM contas"),
    sql("DELETE FROM usuarios"),
    sql("DELETE FROM familias"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')"),
    usuario("u-admin", ADMIN, "administrador"),
    usuario("u-adulto", ADULTO, "adulto"),
    usuario("u-filho", FILHO, "filho"),
    conta("fam-a-corrente", "fam-a", "Banco", "corrente", 1_000_000),
    conta("fam-a-cofre", "fam-a", "Cofrinho secreto", "cofrinho", 200_000),
    conta("fam-b-cofre", "fam-b", "Cofre B", "cofrinho", 800_000),
    meta("m1", "fam-a", "Viagem", 1),
    meta("m2", "fam-a", "Reserva", 0),
    meta("m3", "fam-a", "Antiga", 1, "2026-12-01"),
    meta("m4", "fam-b", "Meta de outra família", 1),
  ]);
});

describe("resumo familiar pela API", () => {
  it.each([FILHO, ADULTO, ADMIN])(
    "FFN-T09-CA-01 / CA-03 / CA-06: %s recebe só os campos do contrato",
    async (como) => {
      const corpo = await resumo(como);

      expect(Object.keys(corpo).sort()).toEqual([
        "dica",
        "mes",
        "metaPoupancaPercentual",
        "metas",
        "percentual",
        "valorPoupadoCentavos",
      ]);
      expect(corpo.mes).toBe("2026-12");
      expect(corpo.metas).toEqual([{ nome: "Viagem", progressoPercentual: 25, atingida: false }]);
      expect(JSON.stringify(corpo)).not.toMatch(
        /Reserva|Antiga|outra família|Cofrinho|Banco|800000|200000/,
      );
    },
  );

  it("FFN-T09-CA-02: o filho não lista lançamentos", async () => {
    await receitaPaga("l1", 100, "2026-12-05");

    const resposta = await pedir(FILHO, "/api/v1/lancamentos");

    expect(resposta.status).toBe(403);
    expect(await resposta.text()).not.toContain("Salário");
  });

  it("FFN-T09-CA-04: R$ 720 de R$ 6.000 são 12%, com a meta de poupança", async () => {
    await receitaPaga("l1", 600_000, "2026-12-05");
    await transferencia("t1", "aporte_reserva", 80_000, "2026-12-10");
    await transferencia("t2", "resgate_reserva", 8_000, "2026-12-11");
    await transferencia("t3", "aporte_reserva", 50_000, "2026-11-30");
    await pedir(ADULTO, "/api/v1/meta-poupanca", "PUT", { percentual: 15 });

    expect(await resumo()).toMatchObject({
      valorPoupadoCentavos: 72_000,
      percentual: 12,
      metaPoupancaPercentual: 15,
    });
  });

  it("FFN-T09-CA-04: sem receita paga, o valor vem sem percentual", async () => {
    await transferencia("t1", "aporte_reserva", 80_000, "2026-12-10");

    expect(await resumo()).toMatchObject({
      valorPoupadoCentavos: 80_000,
      percentual: null,
      metaPoupancaPercentual: null,
    });
  });

  it("FFN-T09-CA-05: os gastos comparados são as despesas pagas da família no intervalo", async () => {
    const lancamento = (
      id: string,
      { familia = "fam-a", tipo = "despesa", estado = "pago", valor = 0, juros = 0, data = "" },
    ) =>
      sql(
        `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, descricao, descricao_busca,
           valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por, criado_em, atualizado_em)
         VALUES ('${id}', '${familia}', '${tipo}', '${estado}', '${familia}-cofre', 'x', 'x', ${valor},
           ${juros}, '${data}', ${estado === "previsto" ? "NULL" : `'${data}'`}, 'u-adulto',
           '2026-01-01', '2026-01-01')`,
      );
    await db.batch([
      lancamento("d1", { valor: 1_000, juros: 50, data: "2026-11-01" }),
      lancamento("d2", { valor: 200, estado: "conciliado", data: "2026-11-16" }),
      lancamento("d3", { valor: 4_000, data: "2026-11-17" }),
      lancamento("d4", { valor: 8_000, data: "2026-10-31" }),
      lancamento("d5", { valor: 16_000, estado: "previsto", data: "2026-11-10" }),
      lancamento("d6", { valor: 32_000, tipo: "receita", data: "2026-11-10" }),
      lancamento("d7", { valor: 64_000, familia: "fam-b", data: "2026-11-10" }),
    ]);

    expect(
      await criarResumoLancamentos(db).despesasPagas("fam-a", "2026-11-01", "2026-11-16"),
    ).toBe(1_250);
  });

  it("FFN-T09-CA-07: meta arquivada some e volta ao ser desarquivada", async () => {
    const nomes = async () => (await resumo()).metas.map((m) => m.nome);
    expect(await nomes()).toEqual(["Viagem"]);

    await pedir(ADULTO, "/api/v1/metas/m3", "PATCH", { arquivada: false });
    expect(await nomes()).toEqual(["Viagem", "Antiga"]);

    await pedir(ADULTO, "/api/v1/metas/m3", "PATCH", { arquivada: true });
    expect(await nomes()).toEqual(["Viagem"]);
  });

  it("FFN-T09-CA-06: quem não tem cadastro recebe 403", async () => {
    expect((await pedir("fora@example.com")).status).toBe(403);
  });
});
