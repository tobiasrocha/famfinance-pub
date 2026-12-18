/** FFN-T10-CA-25 — depois que uma pessoa de fora entrou, o offline não serve cópias. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const armazenamento = vi.hoisted(() => ({
  apagar: vi.fn(() => Promise.resolve()),
  esvaziar: vi.fn(() => Promise.resolve("apagado")),
  gravar: vi.fn(() => Promise.resolve()),
  ler: vi.fn(() => Promise.resolve<unknown>({ contas: [] })),
}));
vi.mock("../src/offline/armazenamento", () => armazenamento);

import { consultar } from "../src/api";

const MARCA = "ffn.foraEntrou";
const semCadastro = () => Promise.resolve(Response.json({ semCadastro: true }));
const semRede = () => Promise.reject(new TypeError("rede"));

function simularLocalStorage() {
  const itens = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (chave: string) => itens.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void itens.set(chave, valor),
    removeItem: (chave: string) => void itens.delete(chave),
  });
  return itens;
}

describe("marca ffn.foraEntrou", () => {
  let itens: Map<string, string>;
  beforeEach(() => {
    vi.clearAllMocks();
    itens = simularLocalStorage();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sem a marca, o offline serve a cópia como antes", async () => {
    vi.stubGlobal("fetch", semRede);

    expect(await consultar("/api/v1/contas")).toEqual({
      estado: "ok",
      dados: { contas: [] },
      doCache: true,
    });
  });

  it("com a limpeza falhando, a marca fica e o offline não devolve cópia", async () => {
    armazenamento.esvaziar.mockResolvedValueOnce("falhou");
    vi.stubGlobal("fetch", semCadastro);
    await consultar("/api/v1/eu");
    expect(itens.has(MARCA)).toBe(true);

    vi.stubGlobal("fetch", semRede);
    expect(await consultar("/api/v1/contas")).toEqual({ estado: "falha", status: 0 });
  });

  it("grava a marca antes de limpar", async () => {
    let marcadaAoLimpar = false;
    armazenamento.esvaziar.mockImplementationOnce(() => {
      marcadaAoLimpar = itens.has(MARCA);
      return Promise.resolve("apagado");
    });
    vi.stubGlobal("fetch", semCadastro);

    await consultar("/api/v1/eu");

    expect(armazenamento.esvaziar).toHaveBeenCalledWith("copias");
    expect(marcadaAoLimpar).toBe(true);
  });

  it("banco que não abre (talvez transitório): a marca fica e o offline segue sem cópias", async () => {
    armazenamento.esvaziar.mockResolvedValueOnce("indisponivel");
    vi.stubGlobal("fetch", semCadastro);
    await consultar("/api/v1/eu");
    expect(itens.has(MARCA)).toBe(true);

    vi.stubGlobal("fetch", semRede);
    expect(await consultar("/api/v1/contas")).toEqual({ estado: "falha", status: 0 });
  });

  it("FFN-T09-CA-06: limpeza falha quando o adulto vira filho e é repetida na abertura seguinte", async () => {
    const eu = (papel: string) => ({ usuarioId: "u1", papel, flags: [] });
    armazenamento.ler.mockResolvedValueOnce(eu("adulto")).mockResolvedValueOnce(eu("filho"));
    armazenamento.esvaziar.mockResolvedValueOnce("falhou");
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json(eu("filho"))));

    await consultar("/api/v1/eu");
    expect(itens.has(MARCA)).toBe(true);

    await consultar("/api/v1/eu");
    expect(armazenamento.esvaziar).toHaveBeenCalledTimes(2);
    expect(itens.has(MARCA)).toBe(false);
  });

  it("a marca some só depois de a limpeza dar certo", async () => {
    itens.set(MARCA, "1");
    armazenamento.esvaziar.mockResolvedValueOnce("falhou");
    vi.stubGlobal("fetch", semCadastro);
    await consultar("/api/v1/eu");
    expect(itens.has(MARCA)).toBe(true);

    await consultar("/api/v1/eu");
    expect(itens.has(MARCA)).toBe(false);
  });
});
