/** FFN-T13 — o status do pedido de acesso não fica no aparelho (T-002.5). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const armazenamento = vi.hoisted(() => ({
  esvaziar: vi.fn(() => Promise.resolve()),
  gravar: vi.fn(() => Promise.resolve()),
  ler: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("../src/offline/armazenamento", () => armazenamento);

import { consultar, copiaSalva } from "../src/api";

describe("consultar /api/v1/eu sem cadastro", () => {
  beforeEach(() => vi.clearAllMocks());

  it("esvazia as cópias e não grava o pedido no aparelho nem na memória", async () => {
    const semCadastro = {
      semCadastro: true,
      solicitacao: { status: "pendente", criadoEm: "2026-12-09", expiraEm: "2026-12-16" },
    };
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json(semCadastro)));

    const resultado = await consultar("/api/v1/eu");

    expect(resultado).toEqual({ estado: "ok", dados: semCadastro, doCache: false });
    expect(armazenamento.esvaziar).toHaveBeenCalledWith("copias");
    expect(armazenamento.gravar).not.toHaveBeenCalled();
    expect(copiaSalva("/api/v1/eu")).toBeUndefined();

    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("rede")));
    expect(await consultar("/api/v1/eu")).toEqual({ estado: "falha", status: 0 });
    vi.unstubAllGlobals();
  });
});
