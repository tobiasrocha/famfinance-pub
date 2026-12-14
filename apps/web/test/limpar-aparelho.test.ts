/** FFN-T10-CA-20 / CA-24 — a limpeza do aparelho apaga tudo e informa se alguma parte falhar. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ordem = vi.hoisted(() => [] as string[]);
const dependencias = vi.hoisted(() => ({
  esvaziar: vi.fn(() => Promise.resolve("apagado" as string)),
  esvaziarCopias: vi.fn(() => Promise.resolve("apagado" as string)),
  pausarFila: vi.fn(() => void ordem.push("pausou")),
  zerarFila: vi.fn(() => void ordem.push("zerou")),
  retomarFila: vi.fn(() => void ordem.push("retomou")),
}));
vi.mock("../src/offline/armazenamento", () => ({ esvaziar: dependencias.esvaziar }));
vi.mock("../src/api", () => ({ esvaziarCopias: dependencias.esvaziarCopias }));
vi.mock("../src/rotas/lancar/envio", () => ({
  pausarFila: dependencias.pausarFila,
  zerarFila: dependencias.zerarFila,
  retomarFila: dependencias.retomarFila,
}));

import { limparAparelho } from "../src/offline/limpar-aparelho";
import { ULTIMA_CONTA } from "../src/offline/ultima-conta";

describe("limparAparelho", () => {
  const itens = new Map<string, string>();
  let removerItem: (chave: string) => void;
  beforeEach(() => {
    vi.clearAllMocks();
    ordem.length = 0;
    itens.clear();
    itens.set(ULTIMA_CONTA, "c1");
    removerItem = (chave) => void itens.delete(chave);
    vi.stubGlobal("localStorage", {
      getItem: (chave: string) => itens.get(chave) ?? null,
      setItem: (chave: string, valor: string) => void itens.set(chave, valor),
      removeItem: (chave: string) => removerItem(chave),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("apaga cópias, fila, memória da fila e última conta e devolve true", async () => {
    expect(await limparAparelho()).toBe("apagado");

    expect(dependencias.esvaziarCopias).toHaveBeenCalled();
    expect(dependencias.esvaziar).toHaveBeenCalledWith("fila");
    expect(itens.has(ULTIMA_CONTA)).toBe(false);
  });

  it("pausa a fila antes de apagar e só a retoma depois de zerá-la", async () => {
    dependencias.esvaziarCopias.mockImplementationOnce(() => {
      ordem.push("apagou");
      return Promise.resolve("apagado" as string);
    });

    await limparAparelho();

    expect(ordem).toEqual(["pausou", "apagou", "zerou", "retomou"]);
  });

  it("FFN-T10-CA-24: devolve false se as cópias não forem apagadas, mas ainda tenta o resto", async () => {
    dependencias.esvaziarCopias.mockResolvedValueOnce("falhou");

    expect(await limparAparelho()).toBe("falhou");
    expect(dependencias.esvaziar).toHaveBeenCalledWith("fila");
    expect(itens.has(ULTIMA_CONTA)).toBe(false);
    expect(ordem.at(-1)).toBe("retomou");
  });

  it("FFN-T10-CA-24: devolve false se a fila não for apagada", async () => {
    dependencias.esvaziar.mockResolvedValueOnce("falhou");

    expect(await limparAparelho()).toBe("falhou");
  });

  it("banco que não abre: limpa o resto e devolve indisponivel", async () => {
    dependencias.esvaziarCopias.mockResolvedValueOnce("indisponivel");
    dependencias.esvaziar.mockResolvedValueOnce("indisponivel");

    expect(await limparAparelho()).toBe("indisponivel");
    expect(itens.has(ULTIMA_CONTA)).toBe(false);
    expect(ordem).toEqual(["pausou", "zerou", "retomou"]);
  });

  it("banco que não abre: grava a marca ffn.foraEntrou para o offline não servir cópias antigas", async () => {
    dependencias.esvaziarCopias.mockResolvedValueOnce("indisponivel");
    dependencias.esvaziar.mockResolvedValueOnce("indisponivel");

    await limparAparelho();

    expect(itens.has("ffn.foraEntrou")).toBe(true);
  });

  it("limpeza que deu certo não grava a marca", async () => {
    await limparAparelho();

    expect(itens.has("ffn.foraEntrou")).toBe(false);
  });

  it("FFN-T10-CA-24: banco que abre mas falha numa parte continua sendo falhou", async () => {
    dependencias.esvaziarCopias.mockResolvedValueOnce("indisponivel");
    dependencias.esvaziar.mockResolvedValueOnce("falhou");

    expect(await limparAparelho()).toBe("falhou");
  });

  it("FFN-T10-CA-24: devolve falhou se o aparelho não deixar apagar a última conta", async () => {
    removerItem = () => {
      throw new DOMException("recusado", "SecurityError");
    };

    expect(await limparAparelho()).toBe("falhou");
    expect(ordem.at(-1)).toBe("retomou");
  });
});
