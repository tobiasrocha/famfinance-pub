/**
 * FFN-ADR-015 / FFN-T10-CA-10 — contrato do adaptador ConsultarMetodoLogin.
 * As fixtures de resposta do get-identity têm forma a confirmar na T-004.9 ([VERIFICAR-1]).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { criarConsultaMetodoLogin } from "../../src/_plataforma/auth/metodo-login-access";
import { AccessIndisponivel } from "../../src/_plataforma/auth/verificador-access";

const CFG = { dominioDoTime: "familia.cloudflareaccess.com", audiencia: "aud-teste" };
const EMAIL = "Admin@Exemplo.com";
const TOKEN = "jwt.segredo.assinatura";

// Forma real observada em produção (T-004.9), com valores fictícios.
const RESPOSTA_REAL = {
  id: "id-ficticio",
  name: "Admin Ficticio",
  email: "admin@exemplo.com",
  idp: { id: "idp-ficticio", type: "google" },
  geo: { country: "BR" },
  user_uuid: "uuid-ficticio",
  account_id: "conta-ficticia",
  iat: 1_700_000_000,
  devicePosture: {},
  ip: "192.0.2.1",
  auth_status: "NONE",
  common_name: "",
  service_token_status: false,
  is_warp: false,
  is_gateway: false,
  version: 0,
};

const identidade = (idp?: unknown, email = "admin@exemplo.com") =>
  Response.json({ email, ...(idp === undefined ? {} : { idp }) });

function criar(respostas: Array<() => Response | Promise<Response>>) {
  let i = 0;
  const buscar = vi.fn(async (_url: string | URL, _init?: RequestInit) => {
    const fabrica = respostas[Math.min(i++, respostas.length - 1)];
    if (fabrica === undefined) throw new Error("sem resposta");
    return fabrica();
  });
  let agora = 1_000_000;
  const consulta = criarConsultaMetodoLogin({ fetch: buscar as typeof fetch, relogio: () => agora });
  return { consulta, buscar, avancar: (ms: number) => (agora += ms) };
}

afterEach(() => vi.restoreAllMocks());

describe("metodo-login-access (contrato)", () => {
  it("google -> google", async () => {
    const { consulta } = criar([() => identidade({ id: "x", type: "google" })]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("google");
  });

  it("onetimepin -> codigo_email", async () => {
    const { consulta } = criar([() => identidade({ id: "x", type: "onetimepin" })]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("codigo_email");
  });

  it("sem idp -> outro", async () => {
    const { consulta } = criar([() => identidade()]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("outro");
  });

  it("tipo desconhecido -> outro", async () => {
    const { consulta } = criar([() => identidade({ id: "x", type: "github" })]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("outro");
  });

  it("resposta malformada -> outro", async () => {
    const { consulta } = criar([() => new Response("não é json")]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("outro");
  });

  it("e-mail divergente -> outro", async () => {
    const { consulta } = criar([() => identidade({ type: "google" }, "outro@exemplo.com")]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("outro");
  });

  it("401 e 403 -> outro, sem nova tentativa", async () => {
    for (const status of [401, 403]) {
      const { consulta, buscar } = criar([() => new Response("", { status })]);
      expect(await consulta(TOKEN, CFG, EMAIL)).toBe("outro");
      expect(buscar).toHaveBeenCalledTimes(1);
    }
  });

  it("5xx -> AccessIndisponivel após uma nova tentativa", async () => {
    const { consulta, buscar } = criar([() => new Response("", { status: 503 })]);
    await expect(consulta(TOKEN, CFG, EMAIL)).rejects.toBeInstanceOf(AccessIndisponivel);
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("timeout ou erro de rede -> AccessIndisponivel", async () => {
    const { consulta } = criar([
      () => {
        throw new DOMException("tempo esgotado", "TimeoutError");
      },
    ]);
    await expect(consulta(TOKEN, CFG, EMAIL)).rejects.toBeInstanceOf(AccessIndisponivel);
  });

  it("uma tentativa falha e a segunda passa", async () => {
    const { consulta, buscar } = criar([
      () => new Response("", { status: 502 }),
      () => identidade({ type: "google" }),
    ]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("google");
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("circuito aberto não faz chamada e fecha após o prazo", async () => {
    const { consulta, buscar, avancar } = criar([
      () => new Response("", { status: 500 }),
      () => new Response("", { status: 500 }),
      () => new Response("", { status: 500 }),
      () => new Response("", { status: 500 }),
      () => new Response("", { status: 500 }),
      () => new Response("", { status: 500 }),
      () => identidade({ type: "google" }),
    ]);
    for (let i = 0; i < 3; i++) {
      await expect(consulta(TOKEN, CFG, EMAIL)).rejects.toBeInstanceOf(AccessIndisponivel);
    }
    expect(buscar).toHaveBeenCalledTimes(6);
    await expect(consulta(TOKEN, CFG, EMAIL)).rejects.toBeInstanceOf(AccessIndisponivel);
    expect(buscar).toHaveBeenCalledTimes(6);
    avancar(31_000);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("google");
  });

  it("cache por nonce evita a segunda chamada", async () => {
    const { consulta, buscar } = criar([() => identidade({ type: "google" })]);
    expect(await consulta(TOKEN, CFG, EMAIL, "nonce-1")).toBe("google");
    expect(await consulta(TOKEN, CFG, EMAIL, "nonce-1")).toBe("google");
    expect(buscar).toHaveBeenCalledTimes(1);
    await consulta(TOKEN, CFG, EMAIL, "nonce-2");
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("mesmo nonce com e-mails diferentes não compartilha o resultado", async () => {
    const { consulta, buscar } = criar([
      () => identidade({ type: "google" }, "admin@exemplo.com"),
      () => identidade({ type: "onetimepin" }, "outra@exemplo.com"),
    ]);
    expect(await consulta(TOKEN, CFG, "admin@exemplo.com", "nonce-1")).toBe("google");
    expect(await consulta(TOKEN, CFG, "outra@exemplo.com", "nonce-1")).toBe("codigo_email");
    expect(await consulta(TOKEN, CFG, "ADMIN@exemplo.com", "nonce-1")).toBe("google");
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("sem nonce não usa cache", async () => {
    const { consulta, buscar } = criar([() => identidade({ type: "google" })]);
    await consulta(TOKEN, CFG, EMAIL);
    await consulta(TOKEN, CFG, EMAIL);
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("cache expira após o TTL", async () => {
    const { consulta, buscar, avancar } = criar([() => identidade({ type: "google" })]);
    await consulta(TOKEN, CFG, EMAIL, "n");
    avancar(5 * 60_000 + 1);
    await consulta(TOKEN, CFG, EMAIL, "n");
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("não cacheia falha", async () => {
    const { consulta, buscar } = criar([
      () => new Response("", { status: 500 }),
      () => new Response("", { status: 500 }),
      () => identidade({ type: "onetimepin" }),
    ]);
    await expect(consulta(TOKEN, CFG, EMAIL, "n")).rejects.toBeInstanceOf(AccessIndisponivel);
    expect(await consulta(TOKEN, CFG, EMAIL, "n")).toBe("codigo_email");
    expect(buscar).toHaveBeenCalledTimes(3);
  });

  it("429 e 408 -> AccessIndisponivel (indisponibilidade, não identidade recusada)", async () => {
    for (const status of [429, 408]) {
      const { consulta } = criar([() => new Response("", { status })]);
      await expect(consulta(TOKEN, CFG, EMAIL, "n")).rejects.toBeInstanceOf(AccessIndisponivel);
    }
  });

  it("429 não é guardado: a chamada seguinte refaz a consulta", async () => {
    const { consulta, buscar } = criar([
      () => new Response("", { status: 429 }),
      () => new Response("", { status: 429 }),
      () => identidade({ type: "google" }),
    ]);
    await expect(consulta(TOKEN, CFG, EMAIL, "n")).rejects.toBeInstanceOf(AccessIndisponivel);
    expect(await consulta(TOKEN, CFG, EMAIL, "n")).toBe("google");
    expect(buscar).toHaveBeenCalledTimes(3);
  });

  it("403 e 404 -> outro e não são guardados", async () => {
    for (const status of [403, 404]) {
      const { consulta, buscar } = criar([
        () => new Response("", { status }),
        () => identidade({ type: "google" }),
      ]);
      expect(await consulta(TOKEN, CFG, EMAIL, "n")).toBe("outro");
      expect(await consulta(TOKEN, CFG, EMAIL, "n")).toBe("google");
      expect(buscar).toHaveBeenCalledTimes(2);
    }
  });

  it("corpo malformado -> outro e não é guardado", async () => {
    const { consulta, buscar } = criar([
      () => new Response("não é json"),
      () => identidade({ type: "google" }),
    ]);
    expect(await consulta(TOKEN, CFG, EMAIL, "n")).toBe("outro");
    expect(await consulta(TOKEN, CFG, EMAIL, "n")).toBe("google");
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("chama exatamente o host do time e envia o token só no cookie CF_Authorization", async () => {
    const { consulta, buscar } = criar([() => identidade({ type: "google" })]);
    await consulta(TOKEN, { ...CFG, dominioDoTime: "https://familia.cloudflareaccess.com/" }, EMAIL);
    const [url, init] = buscar.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://familia.cloudflareaccess.com/cdn-cgi/access/get-identity");
    expect(String(url)).not.toContain(TOKEN);
    const cabecalhos = new Headers(init?.headers);
    expect(cabecalhos.get("cookie")).toBe(`CF_Authorization=${TOKEN}`);
    expect(cabecalhos.get("cf-access-token")).toBeNull();
  });

  it("resposta real do get-identity (google) -> google", async () => {
    const { consulta } = criar([() => Response.json(RESPOSTA_REAL)]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("google");
  });

  it("resposta não-2xx registra só {evento, status}, sem token nem e-mail", async () => {
    const espiao = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { consulta } = criar([() => new Response(`corpo ${EMAIL}`, { status: 403 })]);
    expect(await consulta(TOKEN, CFG, EMAIL)).toBe("outro");
    expect(espiao).toHaveBeenCalledTimes(1);
    const linha = String(espiao.mock.calls[0]?.[0]);
    expect(JSON.parse(linha)).toEqual({ evento: "get_identity_nao_ok", status: 403 });
    expect(linha).not.toContain(TOKEN);
    expect(linha.toLowerCase()).not.toContain("exemplo.com");
  });

  it("não escreve token nem e-mail em console", async () => {
    const espioes = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const { consulta } = criar([() => new Response("", { status: 500 })]);
    await consulta(TOKEN, CFG, EMAIL).catch(() => undefined);
    const { consulta: ok } = criar([() => identidade({ type: "google" })]);
    await ok(TOKEN, CFG, EMAIL, "n");
    for (const e of espioes) expect(e).not.toHaveBeenCalled();
  });
});
