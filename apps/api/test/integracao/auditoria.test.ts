/**
 * FFN-RF-029 / FFN-T10-CA-06 — histórico de alterações. Lançamentos ainda não existem: a alteração observada é a de membros.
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

interface Registro {
  id: string;
  usuarioId: string;
  usuarioNome: string;
  entidade: string;
  entidadeId: string;
  acao: string;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  em: string;
}

async function pedir(
  como: string,
  metodo: "GET" | "POST" | "PATCH",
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

async function historico(como = ADMIN): Promise<Registro[]> {
  const resposta = await pedir(como, "GET", "/api/v1/auditoria");
  expect(resposta.status).toBe(200);
  return (await resposta.json()) as Registro[];
}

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

describe("FFN-T10-CA-06 — histórico de alterações", () => {
  it("FFN-T10-CA-06: outro adulto vê quem alterou, quando e o que mudou", async () => {
    const inicio = new Date().toISOString();
    await pedir(ADMIN, "PATCH", "/api/v1/membros/u-filho", { papel: "adulto" });

    const registros = await historico(ADULTO);

    const estado = {
      id: "u-filho",
      nome: "Nome u-filho",
      email: FILHO,
      ativo: true,
    };
    expect(registros).toEqual([
      {
        id: registros[0]?.id,
        usuarioId: "u-admin",
        usuarioNome: "Nome u-admin",
        entidade: "membro",
        entidadeId: "u-filho",
        acao: "alterar",
        antes: { ...estado, papel: "filho" },
        depois: { ...estado, papel: "adulto" },
        em: registros[0]?.em,
      },
    ]);
    expect((registros[0]?.em ?? "") >= inicio).toBe(true);
  });

  it("FFN-T10-CA-01: o convite fica registrado no histórico", async () => {
    const resposta = await pedir(ADMIN, "POST", "/api/v1/membros", {
      email: "ana@example.com",
      papel: "adulto",
    });
    const criado = (await resposta.json()) as { id: string };

    expect(await historico()).toMatchObject([
      {
        usuarioId: "u-admin",
        entidade: "membro",
        entidadeId: criado.id,
        acao: "convidar",
        antes: null,
        depois: criado,
      },
    ]);
  });

  it("FFN-RF-029: o mais recente vem primeiro, limitado a 100 registros", async () => {
    await db.batch(
      Array.from({ length: 101 }, (_, i) =>
        db
          .prepare(
            `INSERT INTO log_auditoria VALUES (?1, 'fam-a', 'u-admin', 'membro', 'u-filho', 'alterar', NULL, NULL, ?2)`,
          )
          .bind(`r-${i}`, new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString()),
      ),
    );

    const registros = await historico();

    expect(registros).toHaveLength(100);
    expect(registros[0]?.id).toBe("r-100");
    expect(registros.at(-1)?.id).toBe("r-1");
  });

  it.each([
    ["e-mail em uso", "u-filho", { email: ADULTO }, 409],
    ["auto-alteração", "u-admin", { papel: "adulto" }, 422],
    ["membro de outra família", "u-admin-b", { ativo: false }, 404],
  ])(
    "FFN-RF-029: alteração recusada (%s) não entra no histórico",
    async (_c, id, corpo, status) => {
      const resposta = await pedir(ADMIN, "PATCH", `/api/v1/membros/${id}`, corpo);

      expect(resposta.status).toBe(status);
      expect(await historico()).toEqual([]);
    },
  );
});

describe("FFN-RF-029 — autorização do histórico", () => {
  it("FFN-ADR-007: uma família não vê o histórico da outra", async () => {
    await pedir(ADMIN, "PATCH", "/api/v1/membros/u-filho", { papel: "adulto" });

    expect(await historico(ADMIN_B)).toEqual([]);
  });

  it("FFN-RF-029: filho recebe 403", async () => {
    const resposta = await pedir(FILHO, "GET", "/api/v1/auditoria");

    expect(resposta.status).toBe(403);
    expect(resposta.headers.get("content-type")).toContain("application/problem+json");
  });
});
