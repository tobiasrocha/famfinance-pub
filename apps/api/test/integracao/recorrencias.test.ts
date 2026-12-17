/** FFN-RF-006 / FFN-T03-CA-03 / FFN-ADR-010 — contas que se repetem (T-003.24). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { ocorrencias } from "../../src/lancamentos/domain/recorrencia";
import { gerarRecorrencias } from "../../src/lancamentos/drivers/recorrencias";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const CHAVE = "01JFFNREC0R000000000000001";

const ALUGUEL = {
  contaId: "c1",
  categoriaId: "k1",
  descricao: "Aluguel",
  valorCentavos: 200_000,
  diaDoMes: 5,
  inicio: "2027-01-01",
};

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (metodo: "GET" | "POST" | "PATCH", caminho = "", corpo?: unknown, como = ADULTO) =>
  criarApp().request(
    `/api/v1/recorrencias${caminho}`,
    {
      method: metodo,
      headers: { "content-type": "application/json", "idempotency-key": CHAVE },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
    },
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );

const linhas = async (sql: string) => (await db.prepare(sql).all()).results;

const vencimentos = async (estado = "previsto") =>
  (
    await linhas(
      `SELECT vencimento FROM lancamentos WHERE estado = '${estado}' ORDER BY vencimento`,
    )
  ).map((linha) => linha.vencimento);

/** A rotina diária como se fosse a madrugada deste dia. */
const rotina = (dia: string) => gerarRecorrencias(db, new Date(`${dia}T09:00:00Z`));

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  // Só a data é falsa: os temporizadores do D1 local continuam de verdade.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-02T15:00:00Z"));
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM lancamentos",
      "DELETE FROM recorrencias",
      "DELETE FROM categorias",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
      "INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
      "INSERT INTO categorias VALUES ('k1', 'fam-a', 'Casa', NULL, 'despesa', NULL)",
    ].map((sql) => db.prepare(sql)),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe("FFN-ADR-010 — datas", () => {
  it("FFN-ADR-010: dia 31 usa o fim do mês curto e volta ao 31", () => {
    const regra = { diaDoMes: 31, inicio: "2028-01-01", fim: null };

    expect(ocorrencias(regra, regra.inicio, "2028-02-10").map((o) => o.vencimento)).toEqual([
      "2028-01-31",
      "2028-02-29",
      "2028-03-31",
    ]);
  });

  it("FFN-RF-006: respeita o início e o fim", () => {
    const regra = { diaDoMes: 5, inicio: "2027-01-10", fim: "2027-02-05" };

    expect(ocorrencias(regra, regra.inicio, "2027-06-01")).toEqual([
      { competencia: "2027-02", vencimento: "2027-02-05" },
    ]);
  });
});

describe("FFN-RF-006 — recorrência", () => {
  it("FFN-T03-CA-03: gera na criação e a rotina gera os meses seguintes", async () => {
    const resposta = await pedir("POST", "", ALUGUEL);

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toMatchObject({
      id: CHAVE,
      lancamentos: [{ recorrenciaId: CHAVE, tipo: "despesa" }, {}],
    });
    expect(await vencimentos()).toEqual(["2027-01-05", "2027-02-05"]);

    await rotina("2027-02-01");

    expect(await vencimentos()).toEqual(["2027-01-05", "2027-02-05", "2027-03-05"]);
  });

  it("FFN-ADR-010: rodar duas vezes não duplica nem ressuscita cancelado", async () => {
    await pedir("POST", "", ALUGUEL);
    await db
      .prepare("UPDATE lancamentos SET estado = 'cancelado' WHERE vencimento = '2027-02-05'")
      .run();

    expect(await rotina("2027-02-01")).toEqual({ familias: 1, criados: 1 });
    expect(await rotina("2027-02-01")).toEqual({ familias: 1, criados: 0 });
    expect(await vencimentos()).toEqual(["2027-01-05", "2027-03-05"]);
  });

  it("FFN-RF-006: conta arquivada não recebe previsto novo", async () => {
    await pedir("POST", "", ALUGUEL);
    await db.prepare("UPDATE contas SET arquivado_em = '2027-01-03'").run();

    expect(await rotina("2027-02-01")).toEqual({ familias: 1, criados: 0 });
  });

  it("FFN-RF-006: encerrar cancela os futuros e a rotina para de gerar", async () => {
    await pedir("POST", "", ALUGUEL);
    vi.setSystemTime(new Date("2027-01-20T15:00:00Z"));

    const resposta = await pedir("PATCH", `/${CHAVE}`, { ativa: false });

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ ativa: false });
    expect(await vencimentos()).toEqual(["2027-01-05"]);
    expect(await vencimentos("cancelado")).toEqual(["2027-02-05"]);
    expect(await rotina("2027-03-01")).toEqual({ familias: 0, criados: 0 });
    expect(await linhas("SELECT entidade, acao FROM log_auditoria ORDER BY id")).toHaveLength(2);
  });

  it("FFN-RF-006: com data final, só o que passa dela é cancelado", async () => {
    await pedir("POST", "", ALUGUEL);

    await pedir("PATCH", `/${CHAVE}`, { fim: "2027-01-31" });

    expect(await vencimentos()).toEqual(["2027-01-05"]);
  });

  it("FFN-ADR-011: repetir criação ou alteração não duplica nem audita", async () => {
    await pedir("POST", "", ALUGUEL);

    expect((await pedir("POST", "", ALUGUEL)).status).toBe(200);
    expect((await pedir("PATCH", `/${CHAVE}`, { ativa: true })).status).toBe(200);

    expect(await vencimentos()).toHaveLength(2);
    expect(await linhas("SELECT id FROM log_auditoria")).toHaveLength(1);
  });

  it("FFN-RF-006: lista as recorrências", async () => {
    await pedir("POST", "", ALUGUEL);

    expect(await (await pedir("GET")).json()).toMatchObject([
      { id: CHAVE, descricao: "Aluguel", diaDoMes: 5, fim: null, ativa: true },
    ]);
  });

  it.each([
    [{ categoriaId: "nao-existe" }, 404],
    [{ diaDoMes: 32 }, 400],
    [{ inicio: "2025-12-01" }, 422],
    [{ fim: "2026-12-31" }, 422],
  ])("FFN-RF-006: recusa %o sem gravar nada", async (mudanca, status) => {
    expect((await pedir("POST", "", { ...ALUGUEL, ...mudanca })).status).toBe(status);
    expect(await linhas("SELECT id FROM recorrencias")).toEqual([]);
  });

  it("FFN-RF-006: alterar o que não existe ou terminar antes do início é recusado", async () => {
    expect((await pedir("PATCH", "/nao-existe", { ativa: false })).status).toBe(404);
    await pedir("POST", "", ALUGUEL);
    expect((await pedir("PATCH", `/${CHAVE}`, { fim: "2026-12-31" })).status).toBe(422);
    expect((await pedir("PATCH", `/${CHAVE}`, {})).status).toBe(400);
  });

  it("FFN-ADR-010: a rotina faz poucas consultas mesmo com 30 contas que se repetem", async () => {
    const regra = (n: number) =>
      `INSERT INTO recorrencias VALUES ('r${n}', 'fam-a', 'Conta ${n}', 100, 'c1', 'k1', 5, '2027-01-01', NULL, 1, 'u-adulto')`;
    await db.batch(Array.from({ length: 30 }, (_, n) => db.prepare(regra(n))));
    let consultas = 0;
    const contado = {
      prepare: (sql: string) => {
        consultas += 1;
        return db.prepare(sql);
      },
      batch: db.batch.bind(db),
    } as unknown as D1Database;

    await gerarRecorrencias(contado, new Date("2027-01-02T09:00:00Z"));

    expect(consultas).toBeLessThanOrEqual(5);
    expect(await vencimentos()).toHaveLength(60);
  });

  it("FFN-08: filho não cria nem lista", async () => {
    expect((await pedir("POST", "", ALUGUEL, FILHO)).status).toBe(403);
    expect((await pedir("GET", "", undefined, FILHO)).status).toBe(403);
  });
});
