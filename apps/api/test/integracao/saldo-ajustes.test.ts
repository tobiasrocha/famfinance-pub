/** FFN-T07-CA-03/CA-04/CA-05 — o saldo soma os rendimentos dos ajustes (B-029.2). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarSaldoDasContas } from "../../src/contas/index";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (caminho: string) =>
  criarApp().request(
    `/api/v1/${caminho}`,
    {},
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ADULTO, DB: db },
  );

const ajuste = (id: string, familia: string, rendimento: number) =>
  db
    .prepare(
      `INSERT INTO ajustes_saldo VALUES ('${id}', '${familia}', 'invest', '2026-03-10', 0, ${rendimento}, 'u-adulto')`,
    )
    .run();

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 60_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM ajustes_saldo",
      "DELETE FROM contas",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO familias VALUES ('fam-b', 'Família B', '2026-01-01')",
      `INSERT INTO usuarios VALUES ('u-adulto', 'fam-a', 'u', '${ADULTO}', 'adulto', 1, '2026-01-01')`,
      "INSERT INTO contas VALUES ('invest', 'fam-a', 'Invest', 'investimento', NULL, NULL, 1600000, NULL, '2026-01-01')",
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T07-CA-05 — o saldo soma o rendimento", () => {
  it("FFN-T07-CA-03: o saldo da conta e o patrimônio sobem o rendimento", async () => {
    await ajuste("a1", "fam-a", 12_000);

    const contas = (await (await pedir("contas")).json()) as {
      contas: { id: string; saldoCentavos: number }[];
    };
    expect(contas.contas[0]?.saldoCentavos).toBe(1_612_000);
    expect(await criarSaldoDasContas(db).somarAtivas("fam-a")).toBe(1_612_000);
  });

  it("FFN-T07-CA-04: o rendimento negativo reduz o saldo", async () => {
    await ajuste("a1", "fam-a", 12_000);
    await ajuste("a2", "fam-a", -10_000);

    expect(await criarSaldoDasContas(db).somarAtivas("fam-a")).toBe(1_602_000);
  });

  it("FFN-T07-CA-05: ajuste de outra família não entra no saldo", async () => {
    await ajuste("a1", "fam-b", 99_999);

    expect(await criarSaldoDasContas(db).somarAtivas("fam-a")).toBe(1_600_000);
  });
});
