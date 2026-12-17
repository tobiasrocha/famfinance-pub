/** FFN-RF-025 / FFN-T10-CA-07 — editar categorias (T-003.28). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";
const ADULTO = "adulto@example.com";
const CHAVE = "01JFFNCATEG000000000000001";

let db: D1Database;
let encerrar: () => Promise<void>;

const pedir = (metodo: "POST" | "PATCH", caminho: string, corpo: unknown, como = ADMIN) =>
  criarApp().request(
    `/api/v1/categorias${caminho}`,
    {
      method: metodo,
      headers: { "content-type": "application/json", "idempotency-key": CHAVE },
      body: JSON.stringify(corpo),
    },
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );

const criar = (corpo: object) => pedir("POST", "", { nome: "Pets", tipo: "despesa", ...corpo });

const linhas = async (sql: string) => (await db.prepare(sql).all()).results;

const arquivadas = async () =>
  (await linhas("SELECT id FROM categorias WHERE arquivado_em IS NOT NULL ORDER BY id")).map(
    (linha) => linha.id,
  );

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  const categoria = (id: string, nome: string, pai: string) =>
    `INSERT INTO categorias VALUES ('${id}', 'fam-a', '${nome}', ${pai}, 'despesa', NULL)`;
  await db.batch(
    [
      "DELETE FROM categorias WHERE pai_id IS NOT NULL",
      "DELETE FROM categorias",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-admin", ADMIN, "administrador"),
      usuario("u-adulto", ADULTO, "adulto"),
      categoria("moradia", "Moradia", "NULL"),
      categoria("agua", "Água", "'moradia'"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-RF-025 — criar", () => {
  it("FFN-T10-CA-07: cria Pets dentro de Moradia e registra no histórico", async () => {
    const resposta = await criar({ paiId: "moradia" });

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({
      id: CHAVE,
      nome: "Pets",
      tipo: "despesa",
      paiId: "moradia",
      arquivadaEm: null,
    });
    expect(await linhas("SELECT entidade, acao FROM log_auditoria")).toEqual([
      { entidade: "categoria", acao: "criar" },
    ]);
  });

  it("FFN-ADR-011: repetir a chave não duplica", async () => {
    await criar({});

    expect((await criar({})).status).toBe(200);
    expect(await linhas("SELECT id FROM categorias")).toHaveLength(3);
  });

  it.each([
    [{ nome: "moradia" }, 409],
    [{ nome: "agua", paiId: "moradia" }, 409],
    [{ paiId: "agua" }, 422],
    [{ paiId: "moradia", tipo: "receita" }, 422],
    [{ paiId: "nao-existe" }, 404],
    [{ nome: "  " }, 400],
  ])("FFN-RF-025: recusa %o", async (corpo, status) => {
    expect((await criar(corpo)).status).toBe(status);
    expect(await linhas("SELECT id FROM categorias")).toHaveLength(2);
  });

  it("FFN-RF-025: não cria dentro de arquivada", async () => {
    await pedir("PATCH", "/moradia", { arquivada: true });

    expect((await criar({ paiId: "moradia" })).status).toBe(422);
  });

  it("FFN-08: adulto não cria nem altera", async () => {
    const novo = await pedir("POST", "", { nome: "Pets", tipo: "despesa" }, ADULTO);
    const altera = await pedir("PATCH", "/agua", { nome: "Luz" }, ADULTO);

    expect([novo.status, altera.status]).toEqual([403, 403]);
  });
});

describe("FFN-RF-025 — renomear e arquivar", () => {
  it("FFN-RF-025: renomeia, e nome repetido no mesmo nível dá 409", async () => {
    await criar({});

    expect((await pedir("PATCH", "/moradia", { nome: "Casa" })).status).toBe(200);
    expect((await pedir("PATCH", "/moradia", { nome: "PETS" })).status).toBe(409);
    expect((await pedir("PATCH", "/moradia", { nome: "CASA" })).status).toBe(200);
    expect(await linhas("SELECT nome FROM categorias WHERE id = 'moradia'")).toEqual([
      { nome: "CASA" },
    ]);
  });

  it("FFN-RF-025: arquivar a mãe arquiva as filhas; a filha só volta com a mãe", async () => {
    const mae = await pedir("PATCH", "/moradia", { arquivada: true });
    expect(await mae.json()).toMatchObject({ filhasArquivadas: ["agua"] });
    expect(await arquivadas()).toEqual(["agua", "moradia"]);

    expect((await pedir("PATCH", "/agua", { arquivada: false })).status).toBe(422);
    await pedir("PATCH", "/moradia", { arquivada: false });
    expect(await arquivadas()).toEqual(["agua"]);
    expect((await pedir("PATCH", "/agua", { arquivada: false })).status).toBe(200);
    expect(await arquivadas()).toEqual([]);
  });

  it("FFN-ADR-011: repetir não audita; inexistente e corpo vazio são recusados", async () => {
    expect((await pedir("PATCH", "/moradia", { arquivada: false })).status).toBe(200);
    expect(await linhas("SELECT id FROM log_auditoria")).toEqual([]);
    expect((await pedir("PATCH", "/nao-existe", { nome: "X" })).status).toBe(404);
    expect((await pedir("PATCH", "/moradia", {})).status).toBe(400);
  });
});
