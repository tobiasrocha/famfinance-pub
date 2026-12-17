/**
 * FFN-ADR-005 / FFN-RF-033 — middleware do Cloudflare Access. Usa um D1 local em memória
 * e chaves RSA geradas no teste; o JWKS do Access é servido por um `fetch` injetado.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { decodeJwt, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp, type AmbienteWorker } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const TIME = "familia-teste.cloudflareaccess.com";
const EMISSOR = `https://${TIME}`;
const AUD = "aud-de-teste";

type Chave = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
type Db = D1Database;

let encerrar: () => Promise<void>;
let db: Db;
let chave: Chave;
let outraChave: Chave;
let jwks: string;

const buscarJwks = vi.fn<typeof fetch>();
const buscarIdentidade = vi.fn<typeof fetch>();
type TipoIdp = "google" | "onetimepin" | "github";
let tipoIdp: TipoIdp;

/** get-identity simulado: devolve o e-mail do JWT recebido e o provedor de `tipoIdp`. */
function respostaIdentidade(_url: string | URL | Request, init?: RequestInit): Promise<Response> {
  const jwt = (new Headers(init?.headers).get("cookie") ?? "").replace(/^CF_Authorization=/, "");
  return Promise.resolve(Response.json({ email: decodeJwt(jwt).email, idp: { type: tipoIdp } }));
}

function token(opcoes: {
  email?: string;
  aud?: string;
  iss?: string;
  expira?: string | number;
  assinarCom?: Chave;
}): Promise<string> {
  const claims = opcoes.email === undefined ? {} : { email: opcoes.email };
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "chave-1" })
    .setIssuer(opcoes.iss ?? EMISSOR)
    .setAudience(opcoes.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opcoes.expira ?? "1h")
    .sign(opcoes.assinarCom ?? chave);
}

function ambiente(extra: Partial<AmbienteWorker> = {}): AmbienteWorker {
  return {
    ENVIRONMENT: "production",
    ACCESS_AUD: AUD,
    ACCESS_TEAM_DOMAIN: TIME,
    ADMIN_BOOTSTRAP_EMAIL: "admin@example.com",
    DB: db,
    ...extra,
  };
}

function app() {
  const instancia = criarApp({ buscar: buscarJwks, buscarIdentidade });
  instancia.get("/api/v1/teste", (c) => c.json(c.get("identidade")));
  return instancia;
}

async function pedir(
  caminho: string,
  jwt?: string,
  env: AmbienteWorker = ambiente(),
): Promise<Response> {
  const headers: Record<string, string> = jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {};
  return app().request(caminho, { headers }, env);
}

async function contar(tabela: "usuarios" | "familias"): Promise<number> {
  const linha = await db.prepare(`SELECT COUNT(*) AS total FROM ${tabela}`).first<{
    total: number;
  }>();
  return linha?.total ?? -1;
}

async function inserirMembro(email: string, papel: string, ativo = 1): Promise<void> {
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO familias (id, nome, criada_em) VALUES ('fam-1', 'Família Teste', '2026-01-01')"),
    db
      .prepare("INSERT INTO usuarios VALUES (?1, 'fam-1', 'Membro', ?2, ?3, ?4, '2026-01-01')")
      .bind(`id-${email}`, email, papel, ativo),
  ]);
}

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());

  const par = await generateKeyPair("RS256");
  chave = par.privateKey;
  outraChave = (await generateKeyPair("RS256")).privateKey;
  jwks = JSON.stringify({
    keys: [{ ...(await exportJWK(par.publicKey)), kid: "chave-1", alg: "RS256", use: "sig" }],
  });
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  await db.batch([
    db.prepare("DELETE FROM log_auditoria"),
    db.prepare("DELETE FROM usuarios"),
    db.prepare("DELETE FROM familias"),
  ]);
  buscarJwks.mockReset();
  buscarIdentidade.mockReset();
  tipoIdp = "google";
  buscarIdentidade.mockImplementation(respostaIdentidade);
  buscarJwks.mockImplementation(() => Promise.resolve(new Response(jwks)));
});

describe("FFN-ADR-005 — validação do JWT do Access", () => {
  it("FFN-ADR-005: sem JWT responde 401 em problem+json", async () => {
    const resposta = await pedir("/api/v1/teste");

    expect(resposta.status).toBe(401);
    expect(resposta.headers.get("content-type")).toContain("application/problem+json");
    expect(await resposta.json()).toMatchObject({ status: 401 });
  });

  it.each([
    ["texto que não é JWT", () => Promise.resolve("nao-e-jwt")],
    [
      "expirado",
      () => token({ email: "a@example.com", expira: Math.floor(Date.now() / 1000) - 60 }),
    ],
    ["aud errado", () => token({ email: "a@example.com", aud: "outra-aplicacao" })],
    ["iss errado", () => token({ email: "a@example.com", iss: "https://outro.example.com" })],
    ["assinado por outra chave", () => token({ email: "a@example.com", assinarCom: outraChave })],
    ["sem e-mail", () => token({})],
  ])("FFN-ADR-005: JWT %s responde 401", async (_caso, gerar) => {
    await inserirMembro("a@example.com", "adulto");

    const resposta = await pedir("/api/v1/teste", await gerar());

    expect(resposta.status).toBe(401);
  });

  it("FFN-ADR-005: GET /api/v1/saude continua pública", async () => {
    const resposta = await pedir("/api/v1/saude");

    expect(resposta.status).toBe(200);
  });

  it("FFN-ADR-005: sem configuração do Access falha fechado, sem detalhes", async () => {
    const jwt = await token({ email: "a@example.com" });

    const resposta = await pedir("/api/v1/teste", jwt, { ENVIRONMENT: "production", DB: db });

    expect(resposta.status).toBe(500);
    expect(await resposta.text()).not.toMatch(/ACCESS_|stack|\.ts/);
  });

  it("FFN-ADR-005: JWKS fora do ar tenta de novo e responde 500, não 401", async () => {
    buscarJwks.mockImplementation(() => Promise.resolve(new Response("", { status: 503 })));

    const resposta = await pedir("/api/v1/teste", await token({ email: "a@example.com" }));

    expect(resposta.status).toBe(500);
    expect(buscarJwks).toHaveBeenCalledTimes(2);
  });

  it("FFN-ADR-005: após falhas seguidas o circuito abre e para de chamar o Access", async () => {
    buscarJwks.mockImplementation(() => Promise.reject(new TypeError("sem rede")));
    const instancia = criarApp({ buscar: buscarJwks });
    const headers = { "Cf-Access-Jwt-Assertion": await token({ email: "a@example.com" }) };

    for (let i = 0; i < 5; i++) {
      await instancia.request("/api/v1/teste", { headers }, ambiente());
    }

    expect(buscarJwks).toHaveBeenCalledTimes(6);
  });
});

describe("FFN-RF-033 — e-mail autenticado para usuário e papel", () => {
  it("FFN-ADR-002: membro recebe 404 em rota que não existe", async () => {
    await inserirMembro("adulto@example.com", "adulto");
    const jwt = await token({ email: "adulto@example.com" });

    const resposta = await pedir("/api/v1/rota-inexistente", jwt);

    expect(resposta.status).toBe(404);
  });

  it("FFN-RF-033: membro ativo recebe usuário, papel e família (e-mail sem caixa)", async () => {
    await inserirMembro("adulto@example.com", "adulto");

    const resposta = await pedir("/api/v1/teste", await token({ email: "Adulto@Example.com" }));

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({
      tipo: "membro",
      usuarioId: "id-adulto@example.com",
      familiaId: "fam-1",
      papel: "adulto",
    });
  });

  it.each([
    ["sem cadastro", "estranho@example.com"],
    ["desativado", "inativo@example.com"],
  ])("FFN-RF-033: e-mail %s só alcança GET /api/v1/eu", async (_caso, email) => {
    await inserirMembro("inativo@example.com", "adulto", 0);
    const jwt = await token({ email });

    const eu = await pedir("/api/v1/eu", jwt);
    const outra = await pedir("/api/v1/teste", jwt);

    expect(eu.status).toBe(200);
    expect(await eu.json()).toEqual({ semCadastro: true });
    expect(outra.status).toBe(403);
    expect(outra.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("FFN-ADR-005 — bootstrap do primeiro administrador", () => {
  it("FFN-ADR-005: com usuarios vazia, ADMIN_BOOTSTRAP_EMAIL nasce administrador", async () => {
    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(await resposta.json()).toMatchObject({ tipo: "membro", papel: "administrador" });
    expect(await contar("familias")).toBe(1);
    expect(await contar("usuarios")).toBe(1);
  });

  it("FFN-ADR-005: chamadas seguintes e simultâneas não recriam", async () => {
    const jwt = await token({ email: "admin@example.com" });

    const respostas = await Promise.all([1, 2, 3].map(() => pedir("/api/v1/teste", jwt)));
    await pedir("/api/v1/teste", jwt);

    expect(respostas.map((resposta) => resposta.status)).toEqual([200, 200, 200]);
    expect(await contar("familias")).toBe(1);
    expect(await contar("usuarios")).toBe(1);
  });

  it("FFN-ADR-005: com usuarios já populada a variável não cria ninguém", async () => {
    await inserirMembro("adulto@example.com", "adulto");

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(resposta.status).toBe(403);
    expect(await contar("usuarios")).toBe(1);
  });

  it("FFN-ADR-005: outro e-mail não faz bootstrap", async () => {
    const resposta = await pedir("/api/v1/teste", await token({ email: "x@example.com" }));

    expect(resposta.status).toBe(403);
    expect(await contar("usuarios")).toBe(0);
  });
});

describe("FFN-ADR-005 — usuário simulado só em desenvolvimento", () => {
  it("FFN-ADR-005: em development, DEV_FAKE_USER_EMAIL dispensa o JWT", async () => {
    await inserirMembro("filho@example.com", "filho");
    const env = ambiente({ ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: "filho@example.com" });

    const resposta = await pedir("/api/v1/teste", undefined, env);

    expect(await resposta.json()).toMatchObject({ tipo: "membro", papel: "filho" });
  });

  it.each(["production", "preview", undefined])(
    "FFN-ADR-005: com ENVIRONMENT=%j, DEV_FAKE_USER_EMAIL é ignorado",
    async (valor) => {
      await inserirMembro("filho@example.com", "filho");
      const env = ambiente({ DEV_FAKE_USER_EMAIL: "filho@example.com" });
      if (valor === undefined) delete env.ENVIRONMENT;
      else env.ENVIRONMENT = valor;

      const resposta = await pedir("/api/v1/teste", undefined, env);

      expect(resposta.status).toBe(401);
    },
  );
});

const PROBLEMA_ENTRAR_COM_GOOGLE = {
  type: "about:blank",
  title: "Sem permissão",
  status: 403,
  codigo: "entrar_com_google",
};

describe("FFN-T10-CA-10 — administrador só entra por Google", () => {
  it("FFN-T10-CA-10: administrador por código recebe 403 entrar_com_google em /eu e em rota de dados", async () => {
    await inserirMembro("admin@example.com", "administrador");
    tipoIdp = "onetimepin";
    const jwt = await token({ email: "admin@example.com" });

    for (const caminho of ["/api/v1/eu", "/api/v1/teste"]) {
      const resposta = await pedir(caminho, jwt);

      expect(resposta.status).toBe(403);
      expect(resposta.headers.get("content-type")).toContain("application/problem+json");
      expect(await resposta.json()).toEqual(PROBLEMA_ENTRAR_COM_GOOGLE);
    }
  });

  it("FFN-T10-CA-10: administrador por Google passa", async () => {
    await inserirMembro("admin@example.com", "administrador");

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(resposta.status).toBe(200);
  });

  it("FFN-T10-CA-10: provedor desconhecido é recusado", async () => {
    await inserirMembro("admin@example.com", "administrador");
    tipoIdp = "github";

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toMatchObject({ codigo: "entrar_com_google" });
  });

  it("FFN-T10-CA-10: com ADMIN_METODO_LOGIN=observar o código passa", async () => {
    await inserirMembro("admin@example.com", "administrador");
    tipoIdp = "onetimepin";
    const env = ambiente({ ADMIN_METODO_LOGIN: "observar" });

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }), env);

    expect(resposta.status).toBe(200);
  });

  it.each([undefined, "", "invalido", "OBSERVAR"])(
    "FFN-T10-CA-10: ADMIN_METODO_LOGIN=%j vale como exigir",
    async (modo) => {
      await inserirMembro("admin@example.com", "administrador");
      tipoIdp = "onetimepin";
      const env = ambiente();
      if (modo !== undefined) env.ADMIN_METODO_LOGIN = modo;

      const resposta = await pedir(
        "/api/v1/teste",
        await token({ email: "admin@example.com" }),
        env,
      );

      expect(resposta.status).toBe(403);
    },
  );

  it("FFN-T10-CA-10: e-mail divergente na resposta do get-identity é recusado", async () => {
    await inserirMembro("admin@example.com", "administrador");
    buscarIdentidade.mockImplementation(() =>
      Promise.resolve(Response.json({ email: "outro@example.com", idp: { type: "google" } })),
    );

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toMatchObject({ codigo: "entrar_com_google" });
  });

  it("FFN-T10-CA-10: administrador promovido no app é exigido na requisição seguinte", async () => {
    await inserirMembro("ana@example.com", "adulto");
    tipoIdp = "onetimepin";
    const jwt = await token({ email: "ana@example.com" });
    const antes = await pedir("/api/v1/teste", jwt);
    await db
      .prepare("UPDATE usuarios SET papel = 'administrador' WHERE email = ?1")
      .bind("ana@example.com")
      .run();

    const depois = await pedir("/api/v1/teste", jwt);

    expect(antes.status).toBe(200);
    expect(depois.status).toBe(403);
  });

  it("FFN-T10-CA-10: get-identity indisponível responde 500 e não libera o administrador", async () => {
    await inserirMembro("admin@example.com", "administrador");
    buscarIdentidade.mockImplementation(() => Promise.resolve(new Response("", { status: 503 })));

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(resposta.status).toBe(500);
    expect(await resposta.json()).toMatchObject({ status: 500 });
    expect(buscarIdentidade).toHaveBeenCalledTimes(2);
  });

  it("FFN-T10-CA-10: em observar, get-identity indisponível libera", async () => {
    await inserirMembro("admin@example.com", "administrador");
    buscarIdentidade.mockImplementation(() => Promise.resolve(new Response("", { status: 503 })));
    const env = ambiente({ ADMIN_METODO_LOGIN: "observar" });

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }), env);

    expect(resposta.status).toBe(200);
  });

  it("FFN-T10-CA-10: circuito aberto responde 500 sem nova chamada ao get-identity", async () => {
    await inserirMembro("admin@example.com", "administrador");
    buscarIdentidade.mockImplementation(() => Promise.reject(new TypeError("sem rede")));
    const instancia = app();
    const headers = { "Cf-Access-Jwt-Assertion": await token({ email: "admin@example.com" }) };

    for (let i = 0; i < 5; i++) {
      const resposta = await instancia.request("/api/v1/teste", { headers }, ambiente());
      expect(resposta.status).toBe(500);
    }

    expect(buscarIdentidade).toHaveBeenCalledTimes(6);
  });

  it("FFN-T10-CA-10: a recusa e a falha da consulta não registram e-mail nem JWT no console", async () => {
    await inserirMembro("admin@example.com", "administrador");
    tipoIdp = "onetimepin";
    const espioes = [
      vi.spyOn(console, "log").mockImplementation(() => undefined),
      vi.spyOn(console, "error").mockImplementation(() => undefined),
      vi.spyOn(console, "warn").mockImplementation(() => undefined),
    ];
    const jwt = await token({ email: "admin@example.com" });

    await pedir("/api/v1/teste", jwt);
    buscarIdentidade.mockImplementation(() => Promise.resolve(new Response("", { status: 503 })));
    await pedir("/api/v1/teste", jwt);

    const saida = JSON.stringify(espioes.flatMap((espiao) => espiao.mock.calls));
    espioes.forEach((espiao) => espiao.mockRestore());
    expect(saida).not.toContain("admin@example.com");
    expect(saida).not.toContain(jwt);
  });
});

describe("FFN-T10-CA-10 — POST /acesso/solicitacoes também confere o administrador", () => {
  async function solicitar(env: AmbienteWorker): Promise<Response> {
    const headers = {
      "Cf-Access-Jwt-Assertion": await token({ email: "admin@example.com" }),
      "content-type": "application/json",
    };
    return app().request(
      "/api/v1/acesso/solicitacoes",
      { method: "POST", headers, body: "{}" },
      env,
    );
  }

  it("FFN-T10-CA-10: administrador por código recebe 403 entrar_com_google em exigir", async () => {
    await inserirMembro("admin@example.com", "administrador");
    tipoIdp = "onetimepin";

    const resposta = await solicitar(ambiente());

    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toEqual(PROBLEMA_ENTRAR_COM_GOOGLE);
  });

  it("FFN-T10-CA-10: em observar a recusa de método não ocorre", async () => {
    await inserirMembro("admin@example.com", "administrador");
    tipoIdp = "onetimepin";

    const resposta = await solicitar(ambiente({ ADMIN_METODO_LOGIN: "observar" }));

    expect(await resposta.text()).not.toContain("entrar_com_google");
  });
});

describe("FFN-T10-CA-16 — primeiro administrador só por Google", () => {
  it("FFN-T10-CA-16: bootstrap pelo código recebe 403 e usuarios continua vazia", async () => {
    tipoIdp = "onetimepin";

    const resposta = await pedir("/api/v1/eu", await token({ email: "admin@example.com" }));

    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toEqual(PROBLEMA_ENTRAR_COM_GOOGLE);
    expect(await contar("usuarios")).toBe(0);
    expect(await contar("familias")).toBe(0);
  });

  it("FFN-T10-CA-16: com usuarios populada, o e-mail de bootstrap por código vira sem cadastro sem get-identity", async () => {
    await inserirMembro("ana@example.com", "adulto");
    tipoIdp = "onetimepin";
    const jwt = await token({ email: "admin@example.com" });

    const eu = await pedir("/api/v1/eu", jwt);
    const dados = await pedir("/api/v1/teste", jwt);

    expect(await eu.json()).toEqual({ semCadastro: true });
    expect(await dados.json()).toMatchObject({ codigo: "sem_permissao" });
    expect(buscarIdentidade).not.toHaveBeenCalled();
    expect(await contar("usuarios")).toBe(1);
  });

  it("FFN-T10-CA-16: bootstrap por Google cria o administrador", async () => {
    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(await resposta.json()).toMatchObject({ tipo: "membro", papel: "administrador" });
    expect(await contar("usuarios")).toBe(1);
  });

  it("FFN-T10-CA-16: bootstrap com get-identity indisponível responde 500 e não cria", async () => {
    buscarIdentidade.mockImplementation(() => Promise.resolve(new Response("", { status: 503 })));

    const resposta = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }));

    expect(resposta.status).toBe(500);
    expect(await contar("usuarios")).toBe(0);
  });
});

describe("FFN-T10-CA-08/09/17 — demais pessoas não dependem do método", () => {
  it.each(["adulto", "filho"])(
    "FFN-T10-CA-08: %s entra pelo código com o papel e sem consultar o get-identity",
    async (papel) => {
      await inserirMembro("ana@example.com", papel);
      tipoIdp = "onetimepin";

      const resposta = await pedir("/api/v1/teste", await token({ email: "ana@example.com" }));

      expect(resposta.status).toBe(200);
      expect(await resposta.json()).toMatchObject({ tipo: "membro", papel });
      expect(buscarIdentidade).not.toHaveBeenCalled();
    },
  );

  it("FFN-T10-CA-09: e-mail de fora só vê semCadastro e as rotas de dados dão 403", async () => {
    await inserirMembro("ana@example.com", "adulto");
    tipoIdp = "onetimepin";
    const jwt = await token({ email: "fora@example.com" });

    const eu = await pedir("/api/v1/eu", jwt);
    const dados = await pedir("/api/v1/teste", jwt);

    expect(await eu.json()).toEqual({ semCadastro: true });
    expect(dados.status).toBe(403);
    expect(await dados.json()).toMatchObject({ codigo: "sem_permissao" });
    expect(buscarIdentidade).not.toHaveBeenCalled();
  });

  it.each(["administrador", "adulto"])(
    "FFN-T10-CA-17: membro %s desativado recebe 403 nas rotas de dados, por Google ou código",
    async (papel) => {
      await inserirMembro("ana@example.com", papel, 0);
      const jwt = await token({ email: "ana@example.com" });

      for (const idp of ["google", "onetimepin"] as const) {
        tipoIdp = idp;
        const resposta = await pedir("/api/v1/teste", jwt);

        expect(resposta.status).toBe(403);
        expect(await resposta.json()).toMatchObject({ codigo: "sem_permissao" });
      }
      expect(await (await pedir("/api/v1/eu", jwt)).json()).toEqual({ semCadastro: true });
    },
  );
});

describe("FFN-T10-CA-10 — usuário simulado e método em desenvolvimento", () => {
  const dev = (extra: Partial<AmbienteWorker> = {}) =>
    ambiente({ ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: "admin@example.com", ...extra });

  it("FFN-T10-CA-10: em development o método simulado é google", async () => {
    await inserirMembro("admin@example.com", "administrador");

    const resposta = await pedir("/api/v1/teste", undefined, dev());

    expect(resposta.status).toBe(200);
    expect(buscarIdentidade).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-10: DEV_FAKE_METODO_LOGIN=codigo_email reproduz a recusa em development", async () => {
    await inserirMembro("admin@example.com", "administrador");

    const resposta = await pedir(
      "/api/v1/eu",
      undefined,
      dev({ DEV_FAKE_METODO_LOGIN: "codigo_email" }),
    );

    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toEqual(PROBLEMA_ENTRAR_COM_GOOGLE);
  });

  it.each(["production", "preview", undefined])(
    "FFN-T10-CA-10: com ENVIRONMENT=%j, DEV_FAKE_USER_EMAIL e DEV_FAKE_METODO_LOGIN são ignorados",
    async (valor) => {
      await inserirMembro("admin@example.com", "administrador");
      const env = dev({ DEV_FAKE_METODO_LOGIN: "codigo_email" });
      if (valor === undefined) delete env.ENVIRONMENT;
      else env.ENVIRONMENT = valor;

      const semJwt = await pedir("/api/v1/teste", undefined, env);
      const comJwt = await pedir("/api/v1/teste", await token({ email: "admin@example.com" }), env);

      expect(semJwt.status).toBe(401);
      expect(comJwt.status).toBe(200);
      expect(buscarIdentidade).toHaveBeenCalledTimes(1);
    },
  );
});
