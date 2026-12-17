/**
 * FFN-T10-CA-10 / FFN-RF-029 / FFN-07 — auditoria `sessao/login_recusado` (só em /eu) e
 * log estruturado `metodo_login_admin` sem dado pessoal.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { decodeJwt, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp, type AmbienteWorker } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const TIME = "familia-teste.cloudflareaccess.com";
const AUD = "aud-de-teste";
const EMAIL = "admin@example.com";

let encerrar: () => Promise<void>;
let db: D1Database;
let chave: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
let jwks: string;
let tipoIdp: string;
let jwt: string;

const buscarIdentidade = vi.fn<typeof fetch>((_url, init) => {
  const token = (new Headers(init?.headers).get("cookie") ?? "").replace(/^CF_Authorization=/, "");
  return Promise.resolve(Response.json({ email: decodeJwt(token).email, idp: { type: tipoIdp } }));
});

function ambiente(extra: Partial<AmbienteWorker> = {}): AmbienteWorker {
  return {
    ENVIRONMENT: "production",
    ACCESS_AUD: AUD,
    ACCESS_TEAM_DOMAIN: TIME,
    ADMIN_BOOTSTRAP_EMAIL: EMAIL,
    DB: db,
    ...extra,
  };
}

async function pedir(caminho: string, extra: Partial<AmbienteWorker> = {}): Promise<Response> {
  const app = criarApp({
    buscar: () => Promise.resolve(new Response(jwks)),
    buscarIdentidade,
  });
  app.get("/api/v1/teste", (c) => c.json(c.get("identidade")));
  return await app.request(
    caminho,
    { headers: { "Cf-Access-Jwt-Assertion": jwt } },
    ambiente(extra),
  );
}

async function linhasDeAuditoria() {
  const { results } = await db
    .prepare(
      "SELECT usuario_id, entidade, entidade_id, acao, antes_json, depois_json FROM log_auditoria",
    )
    .all<Record<string, string | null>>();
  return results;
}

async function inserirAdministrador(): Promise<void> {
  await db.batch([
    db.prepare("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-1', 'Família Teste', '2026-01-01')"),
    db
      .prepare(
        "INSERT INTO usuarios VALUES ('u-admin', 'fam-1', 'Admin', ?1, 'administrador', 1, '2026-01-01')",
      )
      .bind(EMAIL),
  ]);
}

function espiarConsole() {
  const espioes = (["log", "error", "warn"] as const).map((nivel) =>
    vi.spyOn(console, nivel).mockImplementation(() => undefined),
  );
  const linhas = () =>
    espioes.flatMap((espiao) => espiao.mock.calls.map((chamada) => String(chamada[0])));
  const eventos = () =>
    linhas()
      .map((linha) => JSON.parse(linha) as Record<string, unknown>)
      .filter((registro) => registro.evento === "metodo_login_admin");
  return { linhas, eventos };
}

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
  const par = await generateKeyPair("RS256");
  chave = par.privateKey;
  jwks = JSON.stringify({
    keys: [{ ...(await exportJWK(par.publicKey)), kid: "chave-1", alg: "RS256", use: "sig" }],
  });
  jwt = await new SignJWT({ email: EMAIL, identity_nonce: "nonce-secreto-123" })
    .setProtectedHeader({ alg: "RS256", kid: "chave-1" })
    .setIssuer(`https://${TIME}`)
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(chave);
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
  tipoIdp = "onetimepin";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("FFN-T10-CA-10 — auditoria login_recusado", () => {
  it("FFN-T10-CA-10: recusa em /eu grava exatamente uma linha, sem dado pessoal", async () => {
    await inserirAdministrador();

    const resposta = await pedir("/api/v1/eu");

    expect(resposta.status).toBe(403);
    const linhas = await linhasDeAuditoria();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      usuario_id: "u-admin",
      entidade: "sessao",
      entidade_id: "u-admin",
      acao: "login_recusado",
      antes_json: null,
    });
    expect(JSON.parse(linhas[0]?.depois_json ?? "")).toEqual({
      motivo: "metodo_nao_google",
      metodo: "codigo_email",
    });
    expect(JSON.stringify(linhas)).not.toContain("@");
  });

  it("FFN-T10-CA-10: recusa em rota de dados não grava auditoria", async () => {
    await inserirAdministrador();

    const resposta = await pedir("/api/v1/teste");

    expect(resposta.status).toBe(403);
    expect(await linhasDeAuditoria()).toHaveLength(0);
  });

  it("FFN-T10-CA-10: administrador por Google ou em observar não grava auditoria", async () => {
    await inserirAdministrador();

    await pedir("/api/v1/eu", { ADMIN_METODO_LOGIN: "observar" });
    tipoIdp = "google";
    await pedir("/api/v1/eu");

    expect(await linhasDeAuditoria()).toHaveLength(0);
  });

  it("FFN-T10-CA-16: bootstrap recusado não grava auditoria (não há família)", async () => {
    const resposta = await pedir("/api/v1/eu");

    expect(resposta.status).toBe(403);
    expect(await linhasDeAuditoria()).toHaveLength(0);
  });
});

describe("FFN-T10-CA-10 — auditoria em best effort", () => {
  afterEach(async () => {
    await db.prepare("DROP TRIGGER IF EXISTS falha_auditoria").run();
  });

  it("FFN-T10-CA-10: gravação da auditoria que falha não troca o 403 entrar_com_google", async () => {
    await inserirAdministrador();
    await db
      .prepare(
        "CREATE TRIGGER falha_auditoria BEFORE INSERT ON log_auditoria BEGIN SELECT RAISE(ABORT, 'falha admin@example.com'); END",
      )
      .run();
    const consola = espiarConsole();

    const resposta = await pedir("/api/v1/eu");

    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toMatchObject({ codigo: "entrar_com_google" });
    expect(await linhasDeAuditoria()).toHaveLength(0);
    const saida = consola.linhas().join("\n");
    expect(saida).not.toContain("example.com");
    expect(saida).not.toContain(jwt);
  });

  it("FFN-T10-CA-10: consulta do método indisponível em exigir dá 500, sem evento nem auditoria", async () => {
    await inserirAdministrador();
    buscarIdentidade.mockImplementationOnce(() =>
      Promise.resolve(new Response("", { status: 503 })),
    );
    buscarIdentidade.mockImplementationOnce(() =>
      Promise.resolve(new Response("", { status: 503 })),
    );
    const consola = espiarConsole();

    const resposta = await pedir("/api/v1/eu");

    expect(resposta.status).toBe(500);
    expect(consola.eventos()).toHaveLength(0);
    expect(await linhasDeAuditoria()).toHaveLength(0);
  });
});

describe("FFN-07 — log metodo_login_admin sem PII", () => {
  it.each([
    ["google", {}, "google", "exigir", "aceito"],
    ["onetimepin", { ADMIN_METODO_LOGIN: "observar" }, "codigo_email", "observar", "observado"],
    ["onetimepin", {}, "codigo_email", "exigir", "recusado"],
  ])(
    "FFN-T10-CA-10: idp %s gera evento com os campos certos",
    async (idp, extra, metodo, modo, resultado) => {
      await inserirAdministrador();
      tipoIdp = idp;
      const consola = espiarConsole();

      await pedir("/api/v1/teste", extra);

      const eventos = consola.eventos();
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toEqual({
        request_id: expect.any(String) as string,
        evento: "metodo_login_admin",
        metodo,
        modo,
        resultado,
      });
    },
  );

  it("FFN-T10-CA-16: bootstrap recusado só registra o log", async () => {
    const consola = espiarConsole();

    await pedir("/api/v1/eu");

    expect(consola.eventos()).toMatchObject([{ resultado: "recusado", metodo: "codigo_email" }]);
    expect(await linhasDeAuditoria()).toHaveLength(0);
  });

  it("FFN-07: nenhum log contém e-mail, JWT ou nonce", async () => {
    await inserirAdministrador();
    const consola = espiarConsole();

    await pedir("/api/v1/eu");
    await pedir("/api/v1/eu", { ADMIN_METODO_LOGIN: "observar" });
    tipoIdp = "google";
    await pedir("/api/v1/eu");

    const saida = consola.linhas().join("\n");
    expect(saida).not.toContain("example.com");
    expect(saida).not.toContain(jwt);
    expect(saida).not.toContain("nonce-secreto-123");
  });
});
