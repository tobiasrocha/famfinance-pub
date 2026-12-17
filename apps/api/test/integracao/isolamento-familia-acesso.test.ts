/** FFN-ADR-007, FFN-08 e FFN-RF-034 — isolamento entre famílias nos pedidos de acesso (T-002.6). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarRepositorioSolicitacoesAcesso } from "../../src/administracao/adapters/repositorio-solicitacoes-acesso";
import { criarD1DeTeste } from "../fixtures/d1";

const AGORA = new Date("2026-12-07T12:00:00.000Z");
const EM_BREVE = "2026-12-10T12:00:00.000Z";

const ADMIN_A = "admin-a@example.com";
const ADULTO_A = "adulto-a@example.com";
const FILHO_A = "filho-a@example.com";
const ADMIN_B = "admin-b@example.com";
const ADULTO_B = "adulto-b@example.com";
const FILHO_B = "filho-b@example.com";
const ESTRANHO = "estranho@example.com";

// Pedidos: A tem 2 pendentes e 1 decidido; B tem 2 pendentes e 1 decidido.
const IDS_A = ["sa-pend-1", "sa-pend-2", "sa-rejeitada"];
const IDS_B = ["sb-pend-1", "sb-pend-2", "sb-rejeitada"];

let db: D1Database;
let encerrar: () => Promise<void>;

const ambiente = (como: string) => ({
  ENVIRONMENT: "development",
  DEV_FAKE_USER_EMAIL: como,
  DB: db,
});

const listar = (como: string) =>
  criarApp().request("/api/v1/acesso/solicitacoes", {}, ambiente(como));

const decidir = (id: string, corpo: unknown, como: string) =>
  criarApp().request(
    `/api/v1/acesso/solicitacoes/${id}/decisao`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    },
    ambiente(como),
  );

const eu = (como: string) => criarApp().request("/api/v1/eu", {}, ambiente(como));

const pedirAcesso = (como: string) =>
  criarApp().request(
    "/api/v1/acesso/solicitacoes",
    { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
    ambiente(como),
  );

const sql = (texto: string) => db.prepare(texto);
const linhas = async (consulta: string) => (await sql(consulta).all()).results;

const pedido = (id: string, familia: string, email: string, status = "pendente") =>
  sql(
    `INSERT INTO solicitacoes_acesso (id, familia_id, email, status, criado_em, expira_em)
     VALUES ('${id}', '${familia}', '${email}', '${status}', '2026-12-06T12:00:00.000Z', '${EM_BREVE}')`,
  );

const usuario = (id: string, familia: string, email: string, papel: string, ativo = 1) =>
  sql(
    `INSERT INTO usuarios VALUES ('${id}', '${familia}', '${id}', '${email}', '${papel}', ${ativo}, '2026-01-01')`,
  );

const ids = async (resposta: Response) =>
  ((await resposta.json()) as { id: string }[]).map((p) => p.id).sort();

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  await db.batch([
    sql("DELETE FROM log_auditoria"),
    sql("DELETE FROM solicitacoes_acesso"),
    sql("DELETE FROM usuarios"),
    sql("DELETE FROM familias"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-02')"),
    usuario("u-admin-a", "fam-a", ADMIN_A, "administrador"),
    usuario("u-adulto-a", "fam-a", ADULTO_A, "adulto"),
    usuario("u-filho-a", "fam-a", FILHO_A, "filho"),
    usuario("u-admin-b", "fam-b", ADMIN_B, "administrador"),
    usuario("u-adulto-b", "fam-b", ADULTO_B, "adulto"),
    usuario("u-filho-b", "fam-b", FILHO_B, "filho"),
    pedido("sa-pend-1", "fam-a", "a1@example.com"),
    pedido("sa-pend-2", "fam-a", "a2@example.com"),
    pedido("sa-rejeitada", "fam-a", "a3@example.com", "rejeitada"),
    pedido("sb-pend-1", "fam-b", "b1@example.com"),
    pedido("sb-pend-2", "fam-b", "b2@example.com"),
    pedido("sb-rejeitada", "fam-b", "b3@example.com", "rejeitada"),
  ]);
});

afterEach(() => {
  vi.useRealTimers();
});

const estadoDosPedidos = () =>
  linhas(
    "SELECT id, familia_id, email, status, papel_concedido, decidido_por, decidido_em FROM solicitacoes_acesso ORDER BY id",
  );
const usuarios = () => linhas("SELECT * FROM usuarios ORDER BY id");
const auditoria = () => linhas("SELECT * FROM log_auditoria");

describe("FFN-ADR-007 — listar só a própria família", () => {
  it("FFN-ADR-007: administrador de B lista só os pedidos de B, com ids e contagem", async () => {
    const resposta = await listar(ADMIN_B);

    expect(resposta.status).toBe(200);
    const ids_ = await ids(resposta);
    expect(ids_).toEqual([...IDS_B].sort());
    expect(ids_).toHaveLength(3);
    for (const id of IDS_A) expect(ids_).not.toContain(id);
  });

  it("FFN-ADR-007: administrador de A lista só os pedidos de A, com ids e contagem", async () => {
    const resposta = await listar(ADMIN_A);

    expect(resposta.status).toBe(200);
    const ids_ = await ids(resposta);
    expect(ids_).toEqual([...IDS_A].sort());
    expect(ids_).toHaveLength(3);
    for (const id of IDS_B) expect(ids_).not.toContain(id);
  });

  it("FFN-RF-034: a lista de B não vaza e-mail de pedido de A", async () => {
    const texto = await (await listar(ADMIN_B)).text();

    expect(texto).not.toMatch(/a[123]@example\.com/);
  });

  it("FFN-ADR-007: família sem pedidos recebe lista vazia mesmo com pedidos em outra", async () => {
    await db.batch([sql("DELETE FROM solicitacoes_acesso WHERE familia_id = 'fam-b'")]);

    expect(await (await listar(ADMIN_B)).json()).toEqual([]);
    expect(await ids(await listar(ADMIN_A))).toHaveLength(3);
  });
});

describe("FFN-ADR-007 — decidir só na própria família", () => {
  const casos = [
    ["autorizar adulto", { decisao: "autorizar", papel: "adulto" }],
    ["autorizar filho", { decisao: "autorizar", papel: "filho" }],
    ["rejeitar", { decisao: "rejeitar" }],
  ] as const;

  it.each(casos)(
    "FFN-ADR-007: administrador de B ao %s pedido pendente de A recebe 404 sem alterar nada",
    async (_nome, corpo) => {
      const pedidosAntes = await estadoDosPedidos();
      const usuariosAntes = await usuarios();

      const resposta = await decidir("sa-pend-1", corpo, ADMIN_B);

      expect(resposta.status).toBe(404);
      expect(await estadoDosPedidos()).toEqual(pedidosAntes);
      expect(await linhas("SELECT status FROM solicitacoes_acesso WHERE id = 'sa-pend-1'")).toEqual(
        [{ status: "pendente" }],
      );
      expect(await linhas("SELECT 1 FROM usuarios WHERE email = 'a1@example.com'")).toEqual([]);
      expect(await usuarios()).toEqual(usuariosAntes);
      expect(await auditoria()).toEqual([]);
    },
  );

  it.each(casos)(
    "FFN-ADR-007: administrador de A ao %s pedido pendente de B recebe 404 sem alterar nada",
    async (_nome, corpo) => {
      const pedidosAntes = await estadoDosPedidos();
      const usuariosAntes = await usuarios();

      const resposta = await decidir("sb-pend-1", corpo, ADMIN_A);

      expect(resposta.status).toBe(404);
      expect(await estadoDosPedidos()).toEqual(pedidosAntes);
      expect(await usuarios()).toEqual(usuariosAntes);
      expect(await auditoria()).toEqual([]);
    },
  );

  it("FFN-ADR-007: pedido já decidido de outra família também responde 404, não 409", async () => {
    expect((await decidir("sa-rejeitada", { decisao: "rejeitar" }, ADMIN_B)).status).toBe(404);
    expect((await decidir("sb-rejeitada", { decisao: "rejeitar" }, ADMIN_A)).status).toBe(404);
  });

  it("FFN-ADR-007: cada administrador ainda decide o pedido da própria família, sem tocar na outra", async () => {
    expect(
      (await decidir("sb-pend-1", { decisao: "autorizar", papel: "adulto" }, ADMIN_B)).status,
    ).toBe(200);
    expect((await decidir("sa-pend-1", { decisao: "rejeitar" }, ADMIN_A)).status).toBe(200);

    expect(
      await linhas(
        "SELECT id, status, decidido_por FROM solicitacoes_acesso WHERE id IN ('sa-pend-1','sa-pend-2','sb-pend-1','sb-pend-2') ORDER BY id",
      ),
    ).toEqual([
      { id: "sa-pend-1", status: "rejeitada", decidido_por: "u-admin-a" },
      { id: "sa-pend-2", status: "pendente", decidido_por: null },
      { id: "sb-pend-1", status: "aprovada", decidido_por: "u-admin-b" },
      { id: "sb-pend-2", status: "pendente", decidido_por: null },
    ]);
    expect(await linhas("SELECT familia_id FROM usuarios WHERE email = 'b1@example.com'")).toEqual([
      { familia_id: "fam-b" },
    ]);
  });
});

describe("FFN-08 — quem não é administrador", () => {
  const quem = [
    ["adulto de A", ADULTO_A],
    ["filho de A", FILHO_A],
    ["adulto de B", ADULTO_B],
    ["filho de B", FILHO_B],
    ["sem cadastro", ESTRANHO],
  ];

  it.each(quem)("FFN-08: %s recebe 403 ao listar", async (_papel, email) => {
    expect((await listar(email)).status).toBe(403);
  });

  it.each(quem)("FFN-08: %s recebe 403 ao decidir pedido de A ou de B", async (_papel, email) => {
    const pedidosAntes = await estadoDosPedidos();

    for (const id of ["sa-pend-1", "sb-pend-1"]) {
      expect((await decidir(id, { decisao: "autorizar", papel: "adulto" }, email)).status).toBe(
        403,
      );
      expect((await decidir(id, { decisao: "rejeitar" }, email)).status).toBe(403);
    }

    expect(await estadoDosPedidos()).toEqual(pedidosAntes);
    expect(await auditoria()).toEqual([]);
  });
});

describe("FFN-ADR-007 — e-mail que já é usuário de outra família", () => {
  it.each([
    ["ativo", 1],
    ["desativado", 0],
  ])(
    "FFN-ADR-007: autorizar em A e-mail de usuário %s de B responde 409 email_em_uso e não altera o usuário",
    async (_caso, ativo) => {
      await db.batch([
        usuario("u-viajante", "fam-b", "viajante@example.com", "filho", ativo),
        pedido("sa-viajante", "fam-a", "viajante@example.com"),
      ]);
      const antes = await linhas("SELECT * FROM usuarios WHERE id = 'u-viajante'");

      const resposta = await decidir(
        "sa-viajante",
        { decisao: "autorizar", papel: "adulto" },
        ADMIN_A,
      );

      expect(resposta.status).toBe(409);
      expect(await resposta.json()).toMatchObject({ codigo: "email_em_uso" });
      expect(await linhas("SELECT * FROM usuarios WHERE id = 'u-viajante'")).toEqual(antes);
      expect(antes).toMatchObject([{ familia_id: "fam-b", papel: "filho", ativo }]);
      expect(
        await linhas("SELECT status FROM solicitacoes_acesso WHERE id = 'sa-viajante'"),
      ).toEqual([{ status: "pendente" }]);
      expect(
        await linhas("SELECT 1 FROM usuarios WHERE email = 'viajante@example.com'"),
      ).toHaveLength(1);
      expect(await auditoria()).toEqual([]);
    },
  );
});

describe("FFN-RF-034 — GET /eu de quem não tem cadastro", () => {
  // Contrato da T-002.4: /eu devolve só o status e as datas do PRÓPRIO pedido,
  // sem id, e-mail, família nem pedidos de outras pessoas.
  it("FFN-RF-034: sem cadastro vê só o próprio pedido, mesmo com pedidos em A e B", async () => {
    await db.batch([
      pedido("s-estranho", "fam-a", ESTRANHO),
      pedido("s-estranho-b", "fam-b", "outro@example.com"),
    ]);

    const resposta = await eu(ESTRANHO);
    const texto = await resposta.text();

    expect(resposta.status).toBe(200);
    expect(JSON.parse(texto)).toEqual({
      semCadastro: true,
      solicitacao: {
        status: "pendente",
        criadoEm: "2026-12-06T12:00:00.000Z",
        expiraEm: EM_BREVE,
      },
    });
    expect(texto).not.toMatch(/s-estranho|fam-a|fam-b|@example/);
  });
});

describe("FFN-ADR-007 — limite de pendentes por família", () => {
  const preencher = (familia: string, prefixo: string, quantas: number) =>
    db.batch(
      Array.from({ length: quantas }, (_, i) =>
        pedido(`${prefixo}-${i}`, familia, `${prefixo}${i}@example.com`),
      ),
    );

  it("FFN-ADR-007: pedido novo em A não conta no limite de 10 pendentes de B", async () => {
    await db.batch([sql("DELETE FROM solicitacoes_acesso")]);
    await preencher("fam-b", "lotb", 10);
    const repositorio = criarRepositorioSolicitacoesAcesso(db);
    const novo = (id: string, email: string) => ({
      id,
      email,
      status: "pendente" as const,
      criadoEm: AGORA.toISOString(),
      expiraEm: EM_BREVE,
    });
    const opcoes = { desde: "2026-12-07T11:00:00.000Z", maximoPendentes: 10 };

    // B está cheia; A (vazia) aceita e B continua recusando.
    expect(await repositorio.criar("fam-a", novo("ra-1", "ra1@example.com"), opcoes)).toBe(true);
    expect(await repositorio.criar("fam-b", novo("rb-1", "rb1@example.com"), opcoes)).toBe(false);
    expect(
      await linhas("SELECT COUNT(*) AS n FROM solicitacoes_acesso WHERE familia_id = 'fam-b'"),
    ).toEqual([{ n: 10 }]);
  });

  it("FFN-ADR-007: pendentes de B não bloqueiam o pedido pela API (vai para a família única, A)", async () => {
    await db.batch([sql("DELETE FROM solicitacoes_acesso")]);
    await preencher("fam-b", "lotb", 10);

    const resposta = await pedirAcesso(ESTRANHO);

    expect(resposta.status).toBe(201);
    expect(
      await linhas(
        "SELECT familia_id, email FROM solicitacoes_acesso WHERE email = '" + ESTRANHO + "'",
      ),
    ).toEqual([{ familia_id: "fam-a", email: ESTRANHO }]);
  });

  it("FFN-ADR-007: A cheia não impede B de receber pedido", async () => {
    await db.batch([sql("DELETE FROM solicitacoes_acesso")]);
    await preencher("fam-a", "lota", 10);
    const repositorio = criarRepositorioSolicitacoesAcesso(db);

    expect(
      await repositorio.criar(
        "fam-b",
        {
          id: "rb-1",
          email: "rb1@example.com",
          status: "pendente" as const,
          criadoEm: AGORA.toISOString(),
          expiraEm: EM_BREVE,
        },
        { desde: "2026-12-07T11:00:00.000Z", maximoPendentes: 10 },
      ),
    ).toBe(true);
  });
});
