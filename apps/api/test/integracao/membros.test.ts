/**
 * FFN-RF-024 / FFN-T10-CA-01 — gestão de membros. A identidade vem do usuário simulado; o JWT é coberto em
 * autenticacao.test.ts.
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

interface Membro {
  id: string;
  nome: string;
  email: string;
  papel: string;
  ativo: boolean;
}

async function pedir(
  como: string,
  metodo: "GET" | "POST" | "PATCH",
  caminho: string,
  corpo?: unknown,
  contentType = "application/json",
): Promise<Response> {
  const init: RequestInit = { method: metodo };
  if (corpo !== undefined) {
    init.headers = { "content-type": contentType };
    init.body = typeof corpo === "string" ? corpo : JSON.stringify(corpo);
  }
  return criarApp().request(caminho, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

async function listar(como = ADMIN): Promise<Membro[]> {
  const resposta = await pedir(como, "GET", "/api/v1/membros");
  return (await resposta.json()) as Membro[];
}

function usuarioNoBanco(id: string) {
  return db.prepare("SELECT * FROM usuarios WHERE id = ?1").bind(id).first();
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

describe("FFN-T10-CA-01 — convidar membro", () => {
  it("FFN-T10-CA-01: administrador convida um adulto, que já entra com o papel", async () => {
    const resposta = await pedir(ADMIN, "POST", "/api/v1/membros", {
      email: "Ana@Example.com",
      papel: "adulto",
    });

    expect(resposta.status).toBe(201);
    const criado = (await resposta.json()) as Membro;
    expect(criado).toEqual({
      id: criado.id,
      nome: "ana",
      email: "ana@example.com",
      papel: "adulto",
      ativo: true,
    });
    expect(criado.id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(await usuarioNoBanco(criado.id)).toMatchObject({ familia_id: "fam-a" });

    const eu = await pedir("ana@example.com", "GET", "/api/v1/eu");
    expect(await eu.json()).toMatchObject({ papel: "adulto", familiaId: "fam-a" });
  });

  it("FFN-RF-024: aceita nome informado e papel filho", async () => {
    const resposta = await pedir(ADMIN, "POST", "/api/v1/membros", {
      email: "bia@example.com",
      papel: "filho",
      nome: "  Bia  ",
    });

    expect(await resposta.json()).toMatchObject({ nome: "Bia", papel: "filho" });
  });

  it.each([ADMIN, "ADULTO@example.com", ADMIN_B])(
    "FFN-RF-024: e-mail já cadastrado (%s) responde 409",
    async (email) => {
      const resposta = await pedir(ADMIN, "POST", "/api/v1/membros", { email, papel: "adulto" });

      expect(resposta.status).toBe(409);
    },
  );

  it.each([
    ["e-mail inválido", { email: "nao-e-email", papel: "adulto" }],
    ["papel administrador", { email: "x@example.com", papel: "administrador" }],
    ["campo desconhecido", { email: "x@example.com", papel: "adulto", familiaId: "fam-b" }],
    ["JSON quebrado", "{"],
  ])("FFN-RF-024: %s responde 400 sem criar ninguém", async (_caso, corpo) => {
    const resposta = await pedir(ADMIN, "POST", "/api/v1/membros", corpo);

    expect(resposta.status).toBe(400);
    expect(resposta.headers.get("content-type")).toContain("application/problem+json");
    expect(await listar()).toHaveLength(3);
  });

  it("FFN-07: recusa corpo que não é application/json (proteção contra CSRF)", async () => {
    const resposta = await pedir(
      ADMIN,
      "POST",
      "/api/v1/membros",
      { email: "x@example.com", papel: "adulto" },
      "text/plain",
    );

    expect(resposta.status).toBe(400);
    expect(await listar()).toHaveLength(3);
  });
});

describe("FFN-RF-024 — listar e alterar membros", () => {
  it("FFN-RF-024: lista somente os membros da própria família", async () => {
    const membros = await listar();

    expect(membros.map((membro) => membro.id).sort()).toEqual(["u-admin", "u-adulto", "u-filho"]);
  });

  it("FFN-RF-024: altera o papel e desativa; o desativado perde o acesso", async () => {
    const papel = await pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", { papel: "filho" });
    expect(await papel.json()).toMatchObject({ papel: "filho", ativo: true });

    const desativar = await pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", { ativo: false });
    expect(await desativar.json()).toMatchObject({ papel: "filho", ativo: false });

    expect((await pedir(ADULTO, "GET", "/api/v1/membros")).status).toBe(403);
    expect(await (await pedir(ADULTO, "GET", "/api/v1/eu")).json()).toEqual({ semCadastro: true });
  });

  it.each([
    ["vazio", {}],
    ["papel desconhecido", { papel: "dono" }],
    ["e-mail inválido", { email: "nao-e-email" }],
    ["família", { familiaId: "fam-b" }],
  ])("FFN-RF-024: alteração com corpo %s responde 400", async (_caso, corpo) => {
    const resposta = await pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", corpo);

    expect(resposta.status).toBe(400);
  });

  it("FFN-ADR-007: membro de outra família responde 404 e fica intacto", async () => {
    const resposta = await pedir(ADMIN_B, "PATCH", "/api/v1/membros/u-adulto", { ativo: false });

    expect(resposta.status).toBe(404);
    expect(await usuarioNoBanco("u-adulto")).toMatchObject({ ativo: 1 });
  });
});

describe("FFN-T10-CA-13 — trocar o e-mail de um membro", () => {
  it("FFN-T10-CA-13: o novo e-mail entra com o mesmo papel e o antigo perde o acesso", async () => {
    const resposta = await pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", {
      email: "Novo@Example.com",
    });

    expect(await resposta.json()).toMatchObject({ email: "novo@example.com", papel: "adulto" });
    const novo = await pedir("novo@example.com", "GET", "/api/v1/eu");
    expect(await novo.json()).toMatchObject({ usuarioId: "u-adulto", papel: "adulto" });
    const antigo = await pedir(ADULTO, "GET", "/api/v1/eu");
    expect(await antigo.json()).toEqual({ semCadastro: true });
  });

  it.each([FILHO, ADMIN_B])("FFN-T10-CA-13: e-mail em uso (%s) responde 409", async (email) => {
    const resposta = await pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", { email });

    expect(resposta.status).toBe(409);
    expect(await usuarioNoBanco("u-adulto")).toMatchObject({ email: ADULTO });
  });
});

describe("FFN-T10-CA-14 — dar poderes de administrador", () => {
  it("FFN-T10-CA-14: o promovido passa a gerenciar membros, inclusive quem o promoveu", async () => {
    const promocao = await pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", {
      papel: "administrador",
    });
    expect(await promocao.json()).toMatchObject({ papel: "administrador" });
    expect((await pedir(ADULTO, "GET", "/api/v1/membros")).status).toBe(200);

    const rebaixar = await pedir(ADULTO, "PATCH", "/api/v1/membros/u-admin", { papel: "adulto" });

    expect(rebaixar.status).toBe(200);
    expect((await pedir(ADMIN, "GET", "/api/v1/membros")).status).toBe(403);
  });

  it("FFN-T10-CA-14: rebaixamentos cruzados simultâneos deixam um administrador", async () => {
    await pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", { papel: "administrador" });

    await Promise.all([
      pedir(ADMIN, "PATCH", "/api/v1/membros/u-adulto", { papel: "adulto" }),
      pedir(ADULTO, "PATCH", "/api/v1/membros/u-admin", { papel: "adulto" }),
    ]);

    const linha = await db
      .prepare(
        "SELECT COUNT(*) AS total FROM usuarios WHERE familia_id='fam-a' AND papel='administrador' AND ativo=1",
      )
      .first();
    expect(linha).toEqual({ total: 1 });
  });
});

describe("FFN-T10-CA-15 — ninguém altera o próprio acesso", () => {
  it.each([{ papel: "adulto" }, { ativo: false }, { email: "outro@example.com" }])(
    "FFN-T10-CA-15: administrador não altera a si mesmo (%j)",
    async (corpo) => {
      const resposta = await pedir(ADMIN, "PATCH", "/api/v1/membros/u-admin", corpo);

      expect(resposta.status).toBe(422);
      expect(await usuarioNoBanco("u-admin")).toMatchObject({
        email: ADMIN,
        papel: "administrador",
        ativo: 1,
      });
    },
  );
});

describe("FFN-RF-024 — só o administrador", () => {
  it.each([ADULTO, FILHO])("FFN-RF-024: %s recebe 403 nas três rotas", async (como) => {
    const respostas = await Promise.all([
      pedir(como, "GET", "/api/v1/membros"),
      pedir(como, "POST", "/api/v1/membros", { email: "x@example.com", papel: "adulto" }),
      pedir(como, "PATCH", "/api/v1/membros/u-filho", { papel: "adulto" }),
    ]);

    expect(respostas.map((resposta) => resposta.status)).toEqual([403, 403, 403]);
    expect(await listar()).toHaveLength(3);
    expect(await usuarioNoBanco("u-filho")).toMatchObject({ papel: "filho" });
  });
});
