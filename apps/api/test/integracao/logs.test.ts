/** FFN-16 — logs estruturados sem PII. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";

let db: D1Database;
let encerrar: () => Promise<void>;
let linhas: string[];

async function pedir(caminho: string, corpo?: unknown, banco: D1Database = db) {
  const init: RequestInit =
    corpo === undefined
      ? {}
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(corpo),
        };
  return criarApp().request(caminho, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: ADMIN,
    DB: banco,
  });
}

/** Só o log de requisição; o evento `metodo_login_admin` tem teste próprio (T-004.5). */
const registros = () =>
  linhas
    .map((linha) => JSON.parse(linha) as Record<string, unknown>)
    .filter((registro) => registro.evento === undefined);

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
  await db.batch(
    [
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      `INSERT INTO usuarios VALUES ('u-admin', 'fam-a', 'Nome Admin', '${ADMIN}', 'administrador', 1, '2026-01-01')`,
    ].map((sql) => db.prepare(sql)),
  );
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(() => {
  linhas = [];
  const guardar = (...args: unknown[]) => void linhas.push(args.map(String).join(" "));
  vi.spyOn(console, "log").mockImplementation(guardar);
  vi.spyOn(console, "error").mockImplementation(guardar);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("FFN-16 — log de requisição", () => {
  it("FFN-16: e-mail e nome no corpo não aparecem; só os quatro campos", async () => {
    const resposta = await pedir("/api/v1/membros", {
      email: "segredo@example.com",
      nome: "Nome Sigiloso",
      papel: "adulto",
    });

    expect(resposta.status).toBe(201);
    expect(registros()).toHaveLength(1);
    const [registro] = registros();
    expect(Object.keys(registro ?? {}).sort()).toEqual([
      "duracao_ms",
      "request_id",
      "rota",
      "status",
    ]);
    expect(registro).toMatchObject({
      rota: "POST /api/v1/membros",
      status: 201,
    });
    expect(linhas.join()).not.toMatch(/segredo|Sigiloso|admin@|Nome Admin|fam-a/);
  });

  it.each([
    ["/api/v1/ajuda/artigos?q=segredo", "GET /api/v1/ajuda/artigos", 200],
    ["/api/v1/ajuda/artigos/segredo", "GET /api/v1/ajuda/artigos/:slug{.+}", 404],
    ["/api/v1/nada/segredo@example.com", "GET /api/v1/*", 404],
  ])("FFN-16: registra o padrão da rota, não o caminho (%s)", async (caminho, rota, status) => {
    await pedir(caminho);

    expect(registros()).toMatchObject([{ rota, status }]);
    expect(linhas.join()).not.toContain("segredo");
  });

  it("FFN-16: erro interno é correlacionado sem mensagem nem stack", async () => {
    const quebrado = {
      prepare() {
        throw new Error("falha com segredo@example.com");
      },
    } as unknown as D1Database;

    const resposta = await pedir("/api/v1/membros", undefined, quebrado);

    expect(resposta.status).toBe(500);
    const [erro, requisicao] = registros();
    expect(erro).toEqual({
      request_id: requisicao?.["request_id"],
      erro: expect.any(String) as unknown,
    });
    expect(requisicao).toMatchObject({ status: 500 });
    expect(linhas.join()).not.toContain("segredo");
  });
});

describe("FFN-16 — logs da plataforma", () => {
  it.each(["wrangler.toml", "wrangler.toml.example"])(
    "FFN-16: %s não registra URL nem cabeçalhos das requisições",
    (arquivo) => {
      const texto = readFileSync(join(__dirname, "../../../..", arquivo), "utf-8");

      expect(texto).toMatch(/^invocation_logs = false$/m);
      expect(texto).toMatch(/^redact_query_string = true$/m);
    },
  );
});
