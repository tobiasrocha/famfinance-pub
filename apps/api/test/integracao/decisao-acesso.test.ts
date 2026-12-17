/** FFN-T10-CA-11/12/17 e FFN-RF-034 — listar e decidir pedidos (T-002.3). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarRepositorioSolicitacoesAcesso } from "../../src/administracao/adapters/repositorio-solicitacoes-acesso";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";
const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const ANA = "ana@example.com";
const AGORA = new Date("2026-12-07T12:00:00.000Z");
const EM_BREVE = "2026-12-10T12:00:00.000Z";

let db: D1Database;
let encerrar: () => Promise<void>;

const ambiente = (como: string) => ({
  ENVIRONMENT: "development",
  DEV_FAKE_USER_EMAIL: como,
  DB: db,
});

const listar = (como = ADMIN) =>
  criarApp().request("/api/v1/acesso/solicitacoes", {}, ambiente(como));

function decidir(id: string, corpo: unknown, como = ADMIN, contentType = "application/json") {
  return criarApp().request(
    `/api/v1/acesso/solicitacoes/${id}/decisao`,
    { method: "POST", headers: { "content-type": contentType }, body: JSON.stringify(corpo) },
    ambiente(como),
  );
}

const sql = (texto: string) => db.prepare(texto);
const linhas = async (consulta: string) => (await sql(consulta).all()).results;

function pedido(id: string, email: string, extras = "") {
  return sql(
    `INSERT INTO solicitacoes_acesso (id, familia_id, email, status, criado_em, expira_em)
     VALUES ('${id}', 'fam-a', '${email}', 'pendente', '2026-12-06T12:00:00.000Z', '${EM_BREVE}')${extras}`,
  );
}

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
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')"),
    sql(
      `INSERT INTO usuarios VALUES ('u-admin', 'fam-a', 'Admin', '${ADMIN}', 'administrador', 1, '2026-01-01')`,
    ),
    sql(
      `INSERT INTO usuarios VALUES ('u-adulto', 'fam-a', 'Adulto', '${ADULTO}', 'adulto', 1, '2026-01-01')`,
    ),
    sql(
      `INSERT INTO usuarios VALUES ('u-filho', 'fam-a', 'Filho', '${FILHO}', 'filho', 1, '2026-01-01')`,
    ),
    pedido("s-ana", ANA),
  ]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("FFN-T10-CA-11 — listar pedidos", () => {
  it("FFN-T10-CA-11: administrador vê só a própria família, do mais recente ao mais antigo", async () => {
    await db.batch([
      sql(
        `INSERT INTO solicitacoes_acesso (id, familia_id, email, status, criado_em, expira_em)
         VALUES ('s-novo', 'fam-a', 'novo@example.com', 'pendente', '2026-12-07T08:00:00.000Z', '${EM_BREVE}')`,
      ),
      sql(
        `INSERT INTO solicitacoes_acesso (id, familia_id, email, status, criado_em, expira_em)
         VALUES ('s-outra', 'fam-b', 'outra@example.com', 'pendente', '2026-12-07T09:00:00.000Z', '${EM_BREVE}')`,
      ),
    ]);

    const resposta = await listar();

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual([
      {
        id: "s-novo",
        email: "novo@example.com",
        nome: null,
        status: "pendente",
        criadoEm: "2026-12-07T08:00:00.000Z",
        expiraEm: EM_BREVE,
      },
      {
        id: "s-ana",
        email: ANA,
        nome: null,
        status: "pendente",
        criadoEm: "2026-12-06T12:00:00.000Z",
        expiraEm: EM_BREVE,
      },
    ]);
  });

  it("FFN-T13-CA-04: pendente vencido vira expirada na consulta", async () => {
    vi.setSystemTime(new Date("2026-12-10T12:00:00.000Z"));

    const corpo = (await (await listar()).json()) as { id: string; status: string }[];

    expect(corpo).toMatchObject([{ id: "s-ana", status: "expirada" }]);
    expect(await linhas("SELECT status FROM solicitacoes_acesso")).toEqual([
      { status: "expirada" },
    ]);
  });

  it.each([
    ["adulto", ADULTO],
    ["filho", FILHO],
    ["sem cadastro", "estranho@example.com"],
  ])("FFN-T10-CA-17: %s recebe 403 ao listar", async (_papel, email) => {
    expect((await listar(email)).status).toBe(403);
  });
});

describe("FFN-T10-CA-12 — autorizar e rejeitar", () => {
  it.each(["adulto", "filho"] as const)(
    "FFN-T10-CA-12: autorizar como %s cria o usuário com o papel",
    async (papel) => {
      const resposta = await decidir("s-ana", { decisao: "autorizar", papel });

      expect(resposta.status).toBe(200);
      expect(await resposta.json()).toMatchObject({ id: "s-ana", status: "aprovada" });
      expect(await linhas(`SELECT * FROM usuarios WHERE email = '${ANA}'`)).toMatchObject([
        { familia_id: "fam-a", nome: "ana", papel, ativo: 1 },
      ]);
      expect(await linhas("SELECT * FROM solicitacoes_acesso")).toMatchObject([
        {
          status: "aprovada",
          papel_concedido: papel,
          decidido_por: "u-admin",
          decidido_em: AGORA.toISOString(),
        },
      ]);
    },
  );

  it("FFN-T10-CA-12: rejeitar não cria usuário", async () => {
    const resposta = await decidir("s-ana", { decisao: "rejeitar" });

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ id: "s-ana", status: "rejeitada" });
    expect(await linhas(`SELECT 1 FROM usuarios WHERE email = '${ANA}'`)).toEqual([]);
    expect(await linhas("SELECT * FROM solicitacoes_acesso")).toMatchObject([
      { status: "rejeitada", papel_concedido: null, decidido_por: "u-admin" },
    ]);
  });

  it.each([
    ["papel ausente", { decisao: "autorizar" }],
    ["papel administrador", { decisao: "autorizar", papel: "administrador" }],
    ["papel ao rejeitar", { decisao: "rejeitar", papel: "adulto" }],
    ["decisão desconhecida", { decisao: "talvez" }],
    ["campo extra", { decisao: "rejeitar", email: "x@example.com" }],
  ])("FFN-T10-CA-12: %s responde 422 sem alterar", async (_caso, corpo) => {
    expect((await decidir("s-ana", corpo)).status).toBe(422);
    expect(await linhas("SELECT status FROM solicitacoes_acesso")).toEqual([
      { status: "pendente" },
    ]);
  });

  it("FFN-07: exige Content-Type JSON", async () => {
    const resposta = await decidir("s-ana", { decisao: "rejeitar" }, ADMIN, "text/plain");

    expect(resposta.status).toBe(400);
    expect(await linhas("SELECT status FROM solicitacoes_acesso")).toEqual([
      { status: "pendente" },
    ]);
  });

  it("FFN-T10-CA-12: reativa o membro desativado com o papel escolhido", async () => {
    await db.batch([
      sql(
        `INSERT INTO usuarios VALUES ('u-ana', 'fam-a', 'Ana Silva', '${ANA}', 'adulto', 0, '2026-01-01')`,
      ),
    ]);

    const resposta = await decidir("s-ana", { decisao: "autorizar", papel: "filho" });

    expect(resposta.status).toBe(200);
    expect(await linhas(`SELECT * FROM usuarios WHERE email = '${ANA}'`)).toMatchObject([
      { id: "u-ana", nome: "Ana Silva", papel: "filho", ativo: 1 },
    ]);
    const auditoria = await linhas("SELECT * FROM log_auditoria");
    expect(auditoria).toMatchObject([
      {
        entidade: "solicitacao_acesso",
        entidade_id: "s-ana",
        acao: "autorizar",
        depois_json: JSON.stringify({ decisao: "autorizar", papel: "filho", reativado: true }),
      },
    ]);
  });
});

describe("FFN-T10-CA-12 — pedido que não pode ser decidido", () => {
  it("FFN-T10-CA-12: id inexistente responde 404", async () => {
    expect((await decidir("nao-existe", { decisao: "rejeitar" })).status).toBe(404);
  });

  it("FFN-T10-CA-17: pedido de outra família responde 404 e fica intacto", async () => {
    await sql(
      `INSERT INTO solicitacoes_acesso (id, familia_id, email, status, criado_em, expira_em)
       VALUES ('s-outra', 'fam-b', 'outra@example.com', 'pendente', '2026-12-06T12:00:00.000Z', '${EM_BREVE}')`,
    ).run();

    const resposta = await decidir("s-outra", { decisao: "autorizar", papel: "adulto" });

    expect(resposta.status).toBe(404);
    expect(await linhas("SELECT status FROM solicitacoes_acesso WHERE id = 's-outra'")).toEqual([
      { status: "pendente" },
    ]);
    expect(await linhas("SELECT 1 FROM usuarios WHERE email = 'outra@example.com'")).toEqual([]);
  });

  it("FFN-T10-CA-12: decisão repetida responde 409 e não duplica", async () => {
    await decidir("s-ana", { decisao: "autorizar", papel: "adulto" });

    expect((await decidir("s-ana", { decisao: "rejeitar" })).status).toBe(409);
    expect((await decidir("s-ana", { decisao: "autorizar", papel: "filho" })).status).toBe(409);
    expect(await linhas(`SELECT papel FROM usuarios WHERE email = '${ANA}'`)).toEqual([
      { papel: "adulto" },
    ]);
  });

  it("FFN-T13-CA-04: pedido vencido responde 409 e não cria usuário", async () => {
    vi.setSystemTime(new Date("2026-12-10T12:00:00.000Z"));

    const resposta = await decidir("s-ana", { decisao: "autorizar", papel: "adulto" });

    expect(resposta.status).toBe(409);
    expect(await linhas(`SELECT 1 FROM usuarios WHERE email = '${ANA}'`)).toEqual([]);
    expect(await linhas("SELECT 1 FROM log_auditoria")).toEqual([]);
  });

  it("FFN-T10-CA-12: decisões simultâneas, só uma vence e só um usuário novo existe", async () => {
    const respostas = await Promise.all([
      decidir("s-ana", { decisao: "autorizar", papel: "adulto" }),
      decidir("s-ana", { decisao: "autorizar", papel: "filho" }),
      decidir("s-ana", { decisao: "autorizar", papel: "adulto" }),
    ]);

    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await linhas(`SELECT 1 FROM usuarios WHERE email = '${ANA}'`)).toHaveLength(1);
    expect(await linhas("SELECT COUNT(*) AS n FROM usuarios")).toEqual([{ n: 4 }]);
    expect(await linhas("SELECT status FROM solicitacoes_acesso")).toEqual([{ status: "aprovada" }]);
    expect(await linhas("SELECT 1 FROM log_auditoria")).toHaveLength(1);
  });

  it("FFN-T13-CA-04: um milissegundo antes de vencer ainda decide", async () => {
    vi.setSystemTime(new Date("2026-12-10T11:59:59.999Z"));

    expect((await decidir("s-ana", { decisao: "rejeitar" })).status).toBe(200);
  });

  it("FFN-T10-CA-12: repositório recusa a segunda decisão sem criar nem alterar nada", async () => {
    const repositorio = criarRepositorioSolicitacoesAcesso(db);
    const autorizar = (id: string) =>
      repositorio.decidir(
        "fam-a",
        "s-ana",
        { decisao: "autorizar", papel: "adulto", novoUsuario: { id, nome: "ana" } },
        { autorId: "u-admin", agora: AGORA.toISOString() },
      );

    expect(await autorizar("u-1")).toEqual({ tipo: "decidida", reativado: false });
    expect(await autorizar("u-2")).toEqual({ tipo: "nao_pendente" });
    expect(await linhas(`SELECT id FROM usuarios WHERE email = '${ANA}'`)).toEqual([{ id: "u-1" }]);
  });
});

describe("FFN-T10-CA-12 — e-mail que já tem usuário", () => {
  const usuarioDe = () => linhas(`SELECT * FROM usuarios WHERE email = '${ANA}'`);
  const semAutorizar = async () =>
    expect(await linhas("SELECT acao FROM log_auditoria")).toEqual([]);

  it.each([
    ["membro ativo da mesma família", "fam-a", 1],
    ["membro ativo de outra família", "fam-b", 1],
    ["membro desativado de outra família", "fam-b", 0],
  ])("FFN-T10-CA-12: %s responde 409 e não altera nada", async (_caso, familia, ativo) => {
    await sql(
      `INSERT INTO usuarios VALUES ('u-ana', '${familia}', 'Ana Antiga', '${ANA}', 'filho', ${ativo}, '2026-01-01')`,
    ).run();
    const antes = await usuarioDe();

    const resposta = await decidir("s-ana", { decisao: "autorizar", papel: "adulto" });

    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toMatchObject({ codigo: "email_em_uso" });
    expect(await usuarioDe()).toEqual(antes);
    expect(await linhas("SELECT status, decidido_por FROM solicitacoes_acesso")).toEqual([
      { status: "pendente", decidido_por: null },
    ]);
    await semAutorizar();
  });

  it("FFN-T10-CA-12: rejeitar vale mesmo com o e-mail já cadastrado", async () => {
    await sql(
      `INSERT INTO usuarios VALUES ('u-ana', 'fam-a', 'Ana', '${ANA}', 'adulto', 1, '2026-01-01')`,
    ).run();

    expect((await decidir("s-ana", { decisao: "rejeitar" })).status).toBe(200);
  });
});

describe("FFN-T10-CA-17 — quem não é administrador", () => {
  it.each([
    ["adulto", ADULTO],
    ["filho", FILHO],
    ["sem cadastro", "estranho@example.com"],
  ])("FFN-T10-CA-17: %s recebe 403 ao decidir", async (_papel, email) => {
    const resposta = await decidir("s-ana", { decisao: "autorizar", papel: "adulto" }, email);

    expect(resposta.status).toBe(403);
    expect(await linhas("SELECT status FROM solicitacoes_acesso")).toEqual([
      { status: "pendente" },
    ]);
  });

  it.each([ADULTO, FILHO, "estranho@example.com"])(
    "FFN-T10-CA-17: %s com corpo inválido recebe 403, não 400 nem 422",
    async (email) => {
      expect((await decidir("s-ana", { decisao: "x" }, email)).status).toBe(403);
      expect((await decidir("s-ana", {}, email, "text/plain")).status).toBe(403);
    },
  );
});

describe("FFN-RF-029 — auditoria da decisão", () => {
  it("FFN-RF-034: autorizar e rejeitar gravam o histórico sem e-mail nem nome", async () => {
    await pedido("s-bia", "bia@example.com").run();
    await decidir("s-ana", { decisao: "autorizar", papel: "adulto" });
    await decidir("s-bia", { decisao: "rejeitar" });

    const registros = await linhas(
      "SELECT usuario_id, entidade, entidade_id, acao, antes_json, depois_json FROM log_auditoria ORDER BY em, entidade_id",
    );

    expect(registros).toEqual([
      {
        usuario_id: "u-admin",
        entidade: "solicitacao_acesso",
        entidade_id: "s-ana",
        acao: "autorizar",
        antes_json: null,
        depois_json: JSON.stringify({ decisao: "autorizar", papel: "adulto", reativado: false }),
      },
      {
        usuario_id: "u-admin",
        entidade: "solicitacao_acesso",
        entidade_id: "s-bia",
        acao: "rejeitar",
        antes_json: null,
        depois_json: JSON.stringify({ decisao: "rejeitar" }),
      },
    ]);
    expect(JSON.stringify(registros)).not.toMatch(/@example\.com/);
  });
});
