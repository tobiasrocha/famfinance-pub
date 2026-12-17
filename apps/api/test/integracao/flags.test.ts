/**
 * FFN-RF-030 / FFN-T10-CA-02 — feature flags por família. O sumiço do item no menu é da tela (T-001.12); aqui, `/eu` é o contrato.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";
const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const ADMIN_B = "admin-b@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(
  como: string,
  metodo: "GET" | "PUT",
  caminho: string,
  corpo?: unknown,
): Promise<Response> {
  const init: RequestInit = { method: metodo };
  if (corpo !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request(caminho, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

const alterar = (como: string, chave: string, ligada: boolean) =>
  pedir(como, "PUT", `/api/v1/flags/${chave}`, { ligada });

const listar = async (como = ADMIN) => (await pedir(como, "GET", "/api/v1/flags")).json();

const flagsDeEu = async (como: string) =>
  ((await (await pedir(como, "GET", "/api/v1/eu")).json()) as { flags: string[] }).flags;

const historico = async () => (await pedir(ADMIN, "GET", "/api/v1/auditoria")).json();

const PADRAO = [
  { chave: "help_center_enabled", ligada: true },
  { chave: "sugestoes_enabled", ligada: false },
];

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, familia: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', '${familia}', 'Nome ${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM feature_flags",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')",
      usuario("u-admin", "fam-a", ADMIN, "administrador"),
      usuario("u-adulto", "fam-a", ADULTO, "adulto"),
      usuario("u-filho", "fam-a", FILHO, "filho"),
      usuario("u-admin-b", "fam-b", ADMIN_B, "administrador"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-RF-030 — listar e alterar flags", () => {
  it("FFN-RF-030: sem registro no banco, lista as flags com o padrão", async () => {
    expect(await listar()).toEqual(PADRAO);
  });

  it("FFN-T10-CA-02: desligar a ajuda tira a flag de todos os membros da família", async () => {
    const resposta = await alterar(ADMIN, "help_center_enabled", false);

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ chave: "help_center_enabled", ligada: false });
    for (const como of [ADMIN, ADULTO, FILHO]) {
      expect(await flagsDeEu(como)).not.toContain("help_center_enabled");
    }
  });

  it("FFN-RF-030: religar atualiza o mesmo registro", async () => {
    await alterar(ADMIN, "sugestoes_enabled", true);
    await alterar(ADMIN, "sugestoes_enabled", false);
    await alterar(ADMIN, "sugestoes_enabled", true);

    expect(await flagsDeEu(ADMIN)).toContain("sugestoes_enabled");
    const linhas = await db.prepare("SELECT familia_id, chave, ligada FROM feature_flags").all();
    expect(linhas.results).toEqual([
      { familia_id: "fam-a", chave: "sugestoes_enabled", ligada: 1 },
    ]);
  });

  it("FFN-RF-029: a mudança entra no histórico com antes e depois", async () => {
    await alterar(ADMIN, "help_center_enabled", false);

    expect(await historico()).toMatchObject([
      {
        usuarioId: "u-admin",
        entidade: "flag",
        entidadeId: "help_center_enabled",
        acao: "alterar",
        antes: { chave: "help_center_enabled", ligada: true },
        depois: { chave: "help_center_enabled", ligada: false },
      },
    ]);
  });

  it("FFN-RF-030: flag desconhecida responde 404 sem gravar", async () => {
    const resposta = await alterar(ADMIN, "inexistente_enabled", true);

    expect(resposta.status).toBe(404);
    expect(await historico()).toEqual([]);
    expect(await listar()).toEqual(PADRAO);
  });

  it.each([{}, { ligada: 1 }, { ligada: true, familiaId: "fam-b" }])(
    "FFN-07: corpo inválido (%j) responde 400",
    async (corpo) => {
      const resposta = await pedir(ADMIN, "PUT", "/api/v1/flags/sugestoes_enabled", corpo);

      expect(resposta.status).toBe(400);
      expect(await listar()).toEqual(PADRAO);
    },
  );
});

describe("FFN-RF-030 — autorização", () => {
  it.each([ADULTO, FILHO])("FFN-RF-030: %s recebe 403 nas duas rotas", async (como) => {
    const respostas = [
      await pedir(como, "GET", "/api/v1/flags"),
      await alterar(como, "help_center_enabled", false),
      await alterar(como, "inexistente_enabled", false),
    ];

    expect(respostas.map((resposta) => resposta.status)).toEqual([403, 403, 403]);
    expect(await listar()).toEqual(PADRAO);
  });

  it("FFN-ADR-007: alterar numa família não muda a outra", async () => {
    await alterar(ADMIN_B, "help_center_enabled", false);

    expect(await listar(ADMIN)).toEqual(PADRAO);
    expect(await flagsDeEu(ADMIN)).toContain("help_center_enabled");
  });
});
