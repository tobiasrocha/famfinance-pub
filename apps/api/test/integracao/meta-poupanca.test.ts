/** FFN-T06-CA-14 e CA-17 — GET e PUT /api/v1/meta-poupanca (B-048.3). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

function pedir(metodo: "GET" | "PUT", corpo?: string, como = ADULTO) {
  const init: RequestInit = { method: metodo };
  if (corpo !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = corpo;
  }
  return criarApp().request("/api/v1/meta-poupanca", init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

const salvar = (percentual: unknown) => pedir("PUT", JSON.stringify({ percentual }));
const lida = async (): Promise<unknown> => (await pedir("GET")).json();
const auditoria = async () =>
  (
    await db
      .prepare(
        "SELECT entidade, entidade_id, acao, antes_json, depois_json FROM log_auditoria ORDER BY id",
      )
      .all()
  ).results;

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
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("meta de poupança pela API", () => {
  it("FFN-T06-CA-14: salvar 15% fica salvo e remover volta a sem meta", async () => {
    expect(await lida()).toEqual({ percentual: null });

    const salva = await salvar(15);
    expect(salva.status).toBe(200);
    expect(await salva.json()).toEqual({ percentual: 15 });
    expect(await lida()).toEqual({ percentual: 15 });

    expect(await (await salvar(null)).json()).toEqual({ percentual: null });
    expect(await lida()).toEqual({ percentual: null });
  });

  it("FFN-T06-CA-14: 0, 101, negativo e decimal respondem 422 sem mudar nada", async () => {
    await salvar(15);
    for (const percentual of [0, 101, -1, 15.5]) {
      expect((await salvar(percentual)).status).toBe(422);
    }
    expect(await lida()).toEqual({ percentual: 15 });
    expect(await auditoria()).toHaveLength(1);
  });

  it("FFN-T06-CA-14: corpo malformado responde 400", async () => {
    for (const corpo of ["{}", '{"percentual":"15"}', '{"percentual":15,"outro":1}', "x"]) {
      expect((await pedir("PUT", corpo)).status).toBe(400);
    }
    expect(await lida()).toEqual({ percentual: null });
  });

  it("FFN-T06-CA-14: a auditoria guarda só o percentual, e repetir não cria linha", async () => {
    await salvar(15);
    expect((await salvar(15)).status).toBe(200);
    await salvar(null);

    expect(await auditoria()).toEqual([
      {
        entidade: "meta_poupanca",
        entidade_id: "fam-a",
        acao: "alterar",
        antes_json: '{"percentual":null}',
        depois_json: '{"percentual":15}',
      },
      {
        entidade: "meta_poupanca",
        entidade_id: "fam-a",
        acao: "alterar",
        antes_json: '{"percentual":15}',
        depois_json: '{"percentual":null}',
      },
    ]);
  });

  it("FFN-T06-CA-17: filho recebe 403 antes de o corpo ser lido", async () => {
    expect((await pedir("PUT", "isto não é JSON", FILHO)).status).toBe(403);
    expect((await pedir("GET", undefined, FILHO)).status).toBe(403);
    expect(await lida()).toEqual({ percentual: null });
  });
});
