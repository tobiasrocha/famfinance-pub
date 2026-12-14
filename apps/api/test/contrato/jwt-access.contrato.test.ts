/**
 * FFN-RF-033 / FFN-ADR-005 / FFN-T10-CA-08/09 — teste de contrato do JWT do Cloudflare Access.
 * Tokens RS256 assinados com par de chaves gerado no teste; o JWKS é injetado por `fetch`.
 */
import { createHmac } from "node:crypto";

import { exportJWK, exportSPKI, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import { criarVerificadorAccess } from "../../src/_plataforma/auth/verificador-access";

const TIME = "familia-teste.cloudflareaccess.com";
const EMISSOR = `https://${TIME}`;
const AUD = "aud-de-teste";
const CONFIG = { dominioDoTime: TIME, audiencia: AUD };

type Par = Awaited<ReturnType<typeof generateKeyPair>>;

let par: Par;
let chavePublicaPem: string;
let verificar: ReturnType<typeof criarVerificadorAccess>;

interface Opcoes {
  claims?: Record<string, unknown>;
  aud?: string | string[];
  iss?: string;
  kid?: string;
  nbf?: number;
  semExp?: boolean;
}

function assinar(opcoes: Opcoes = {}): Promise<string> {
  const jwt = new SignJWT(opcoes.claims ?? { email: "a@example.com" })
    .setProtectedHeader({ alg: "RS256", kid: opcoes.kid ?? "chave-1" })
    .setIssuer(opcoes.iss ?? EMISSOR)
    .setAudience(opcoes.aud ?? AUD)
    .setIssuedAt();
  if (!opcoes.semExp) jwt.setExpirationTime("1h");
  if (opcoes.nbf !== undefined) jwt.setNotBefore(opcoes.nbf);
  return jwt.sign(par.privateKey);
}

function b64url(valor: object | Buffer): string {
  const bytes = Buffer.isBuffer(valor) ? valor : Buffer.from(JSON.stringify(valor));
  return bytes.toString("base64url");
}

function agora(): number {
  return Math.floor(Date.now() / 1000);
}

beforeAll(async () => {
  par = await generateKeyPair("RS256");
  chavePublicaPem = await exportSPKI(par.publicKey);
  const jwks = JSON.stringify({
    keys: [{ ...(await exportJWK(par.publicKey)), kid: "chave-1", alg: "RS256", use: "sig" }],
  });
  verificar = criarVerificadorAccess(() => Promise.resolve(new Response(jwks)));
}, 60_000);

describe("FFN-RF-033 / FFN-T10-CA-08 — contrato: tokens rejeitados", () => {
  it("FFN-T10-CA-08: rejeita alg:none", async () => {
    const corpo = { email: "a@example.com", iss: EMISSOR, aud: AUD, exp: agora() + 3600 };
    const token = `${b64url({ alg: "none", typ: "JWT" })}.${b64url(corpo)}.`;

    expect(await verificar(token, CONFIG)).toBeUndefined();
  });

  it("FFN-T10-CA-08: rejeita HS256 assinado com a chave pública", async () => {
    const cabecalho = b64url({ alg: "HS256", typ: "JWT", kid: "chave-1" });
    const corpo = b64url({ email: "a@example.com", iss: EMISSOR, aud: AUD, exp: agora() + 3600 });
    const assinatura = createHmac("sha256", chavePublicaPem)
      .update(`${cabecalho}.${corpo}`)
      .digest();
    const token = `${cabecalho}.${corpo}.${b64url(assinatura)}`;

    expect(await verificar(token, CONFIG)).toBeUndefined();
  });

  it("FFN-T10-CA-08: rejeita nbf no futuro", async () => {
    const token = await assinar({ nbf: agora() + 3600 });

    expect(await verificar(token, CONFIG)).toBeUndefined();
  });

  it("FFN-T10-CA-08: rejeita kid desconhecido", async () => {
    const token = await assinar({ kid: "chave-desconhecida" });

    expect(await verificar(token, CONFIG)).toBeUndefined();
  });

  it("FFN-T10-CA-08: rejeita exp ausente", async () => {
    const token = await assinar({ semExp: true });

    expect(await verificar(token, CONFIG)).toBeUndefined();
  });

  it("FFN-T10-CA-08: rejeita e-mail vazio", async () => {
    const token = await assinar({ claims: { email: "" } });

    expect(await verificar(token, CONFIG)).toBeUndefined();
  });
});

describe("FFN-RF-033 / FFN-T10-CA-09 — contrato: tokens aceitos", () => {
  it("FFN-T10-CA-09: aceita aud em array que contém o valor configurado", async () => {
    const token = await assinar({ aud: ["outra-aud", AUD] });

    expect(await verificar(token, CONFIG)).toEqual({ email: "a@example.com" });
  });

  it("FFN-T10-CA-09: iss com barra final configurada continua aceito", async () => {
    const token = await assinar();

    const aceito = await verificar(token, { dominioDoTime: `https://${TIME}/`, audiencia: AUD });

    expect(aceito).toEqual({ email: "a@example.com" });
  });

  it("FFN-T10-CA-09: repassa identity_nonce em identityNonce", async () => {
    const token = await assinar({
      claims: { email: "a@example.com", identity_nonce: "nonce-123" },
    });

    expect(await verificar(token, CONFIG)).toEqual({
      email: "a@example.com",
      identityNonce: "nonce-123",
    });
  });

  it("FFN-T10-CA-09: ignora identity_nonce que não seja texto", async () => {
    const token = await assinar({ claims: { email: "a@example.com", identity_nonce: 42 } });

    expect(await verificar(token, CONFIG)).toEqual({ email: "a@example.com" });
  });

  it("FFN-RF-033: e-mail é normalizado em minúsculas", async () => {
    const token = await assinar({ claims: { email: "Adulto@Example.COM" } });

    expect(await verificar(token, CONFIG)).toEqual({ email: "adulto@example.com" });
  });
});
