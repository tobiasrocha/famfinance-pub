/** FFN-T09-CA-08 — limpeza que falha com o localStorage bloqueado é repetida (FFN-B-060). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const armazenamento = vi.hoisted(() => {
  const copias = new Map<string, unknown>();
  return {
    copias,
    apagar: vi.fn((_loja: string, chave: string) => {
      copias.delete(chave);
      return Promise.resolve();
    }),
    esvaziar: vi.fn(() => Promise.resolve("falhou")),
    gravar: vi.fn((_loja: string, chave: string, valor: unknown) => {
      copias.set(chave, valor);
      return Promise.resolve();
    }),
    ler: vi.fn((_loja: string, chave: string) => Promise.resolve(copias.get(chave))),
  };
});
vi.mock("../src/offline/armazenamento", () => armazenamento);

import { consultar } from "../src/api";

const EU = "/api/v1/eu";
const eu = (papel: string) => ({ usuarioId: "u1", papel, flags: [] });
const bloqueado = () => {
  throw new Error("bloqueado");
};

describe("cópias de adulto no aparelho do filho", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    armazenamento.copias.clear();
    armazenamento.copias.set(EU, eu("adulto"));
    vi.stubGlobal("localStorage", {
      getItem: bloqueado,
      setItem: bloqueado,
      removeItem: bloqueado,
    });
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json(eu("filho"))));
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(["falhou", "indisponivel"])(
    "FFN-T09-CA-08: com a limpeza em '%s', o perfil do filho não é gravado e a limpeza se repete",
    async (limpeza) => {
      armazenamento.esvaziar.mockResolvedValue(limpeza);

      expect(await consultar(EU)).toEqual({ estado: "ok", dados: eu("filho"), doCache: false });
      expect(armazenamento.gravar).not.toHaveBeenCalled();
      expect(armazenamento.copias.has(EU)).toBe(false);

      await consultar(EU);
      expect(armazenamento.esvaziar).toHaveBeenCalledTimes(2);
    },
  );

  it("FFN-T09-CA-08: recarregado sem internet, o app não abre como adulto", async () => {
    armazenamento.esvaziar.mockResolvedValue("falhou");
    await consultar(EU);

    vi.resetModules();
    const recarregado = await import("../src/api");
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("rede")));

    expect(await recarregado.consultar(EU)).toEqual({ estado: "falha", status: 0 });
  });

  it("FFN-T09-CA-08: entre adultos, o perfil anterior continua no aparelho", async () => {
    armazenamento.esvaziar.mockResolvedValue("falhou");
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ ...eu("adulto"), usuarioId: "u2" })),
    );

    await consultar(EU);

    expect(armazenamento.apagar).not.toHaveBeenCalled();
    expect(armazenamento.copias.get(EU)).toEqual(eu("adulto"));
  });

  it("FFN-T09-CA-08: quando a limpeza passa a funcionar, o perfil do filho é gravado", async () => {
    armazenamento.esvaziar.mockResolvedValueOnce("falhou").mockResolvedValueOnce("apagado");

    await consultar(EU);
    await consultar(EU);

    expect(armazenamento.gravar).toHaveBeenCalledTimes(1);
    expect(armazenamento.copias.get(EU)).toEqual(eu("filho"));
  });
});
