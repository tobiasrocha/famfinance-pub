/** FFN-T10-CA-10 — o 403 `entrar_com_google` apaga as cópias do aparelho (T-004.6). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const armazenamento = vi.hoisted(() => ({
  esvaziar: vi.fn(() => Promise.resolve()),
  gravar: vi.fn(() => Promise.resolve()),
  ler: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("../src/offline/armazenamento", () => armazenamento);

import { consultar, copiaSalva } from "../src/api";

const problema = (status: number, codigo: string) =>
  new Response(JSON.stringify({ type: "about:blank", status, codigo }), {
    status,
    headers: { "content-type": "application/problem+json" },
  });

describe("consultar /api/v1/eu", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it("FFN-T10-CA-10: 403 entrar_com_google esvazia as cópias e expõe o código", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ contas: [] })));
    await consultar("/api/v1/contas");
    expect(copiaSalva("/api/v1/contas")).toBeDefined();

    vi.stubGlobal("fetch", () => Promise.resolve(problema(403, "entrar_com_google")));
    const resultado = await consultar("/api/v1/eu");

    expect(resultado).toEqual({ estado: "falha", status: 403, codigo: "entrar_com_google" });
    expect(armazenamento.esvaziar).toHaveBeenCalledWith("copias");
    expect(copiaSalva("/api/v1/contas")).toBeUndefined();
  });

  it("FFN-T10-CA-10: se esvaziar falhar, ainda devolve a falha 403 e não a cópia antiga", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ usuarioId: "u1" })));
    await consultar("/api/v1/eu");
    armazenamento.esvaziar.mockRejectedValueOnce(new Error("indexeddb"));
    armazenamento.ler.mockResolvedValue({ usuarioId: "u1" } as never);

    vi.stubGlobal("fetch", () => Promise.resolve(problema(403, "entrar_com_google")));
    const resultado = await consultar("/api/v1/eu");

    expect(resultado).toEqual({ estado: "falha", status: 403, codigo: "entrar_com_google" });
    expect(copiaSalva("/api/v1/eu")).toBeUndefined();
    armazenamento.ler.mockResolvedValue(undefined);
  });

  it("FFN-T10-CA-10: 403 de outro código não esvazia as cópias", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(problema(403, "sem_permissao")));

    const resultado = await consultar("/api/v1/eu");

    expect(resultado).toEqual({ estado: "falha", status: 403, codigo: "sem_permissao" });
    expect(armazenamento.esvaziar).not.toHaveBeenCalled();
  });

  it("falha sem corpo problem+json segue sem código", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("x", { status: 502 })));

    expect(await consultar("/api/v1/eu")).toEqual({ estado: "falha", status: 502 });
    expect(armazenamento.esvaziar).not.toHaveBeenCalled();
  });
});
