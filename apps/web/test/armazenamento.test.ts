/** FFN-T10-CA-24 — `esvaziar` informa se o aparelho deixou apagar (IndexedDB simulado à mão). */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { esvaziar, gravar, ler } from "../src/offline/armazenamento";

const estado = { recusar: false, naoAbre: false };
const lojas = new Map<string, Map<string, unknown>>();

/** Só o que `armazenamento.ts` usa: abrir, transação, e um resultado entregue em `oncomplete`. */
function simularIndexedDB() {
  const transacao = (nome: string) => {
    const loja = lojas.get(nome) ?? new Map<string, unknown>();
    lojas.set(nome, loja);
    const tx: { oncomplete?: () => void; onabort?: () => void; objectStore: () => unknown } = {
      objectStore: () => {
        const pedido = <T>(resultado: T, efeito: () => void = () => undefined) => {
          setTimeout(() => {
            if (estado.recusar) return tx.onabort?.();
            efeito();
            tx.oncomplete?.();
          });
          return { result: resultado };
        };
        return {
          get: (chave: string) => pedido(loja.get(chave)),
          put: (valor: unknown, chave: string) => pedido(chave, () => loja.set(chave, valor)),
          clear: () => pedido(undefined, () => loja.clear()),
        };
      },
    };
    return tx;
  };
  const banco = { transaction: transacao, createObjectStore: () => undefined };
  vi.stubGlobal("indexedDB", {
    open: () => {
      const pedido: {
        result: unknown;
        onsuccess?: () => void;
        onerror?: () => void;
        onupgradeneeded?: () => void;
      } = { result: banco };
      setTimeout(() => {
        if (estado.naoAbre) return pedido.onerror?.();
        pedido.onupgradeneeded?.();
        pedido.onsuccess?.();
      });
      return pedido;
    },
  });
}

describe("esvaziar", () => {
  beforeAll(simularIndexedDB);
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => {
    estado.recusar = false;
  });

  it("apaga a loja e devolve apagado", async () => {
    await gravar("copias", "a", 1);
    expect(await ler("copias", "a")).toBe(1);

    expect(await esvaziar("copias")).toBe("apagado");
    expect(await ler("copias", "a")).toBeUndefined();
  });

  it("FFN-T10-CA-24: devolve falhou quando o aparelho recusa", async () => {
    await gravar("fila", "a", 1);
    estado.recusar = true;

    expect(await esvaziar("fila")).toBe("falhou");
  });
});

describe("esvaziar com o banco que não abre", () => {
  beforeAll(simularIndexedDB);
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => {
    estado.recusar = false;
    estado.naoAbre = false;
    vi.resetModules();
  });

  it("devolve indisponivel (não há o que apagar) e tenta abrir de novo na vez seguinte", async () => {
    const { esvaziar: esvaziarNovo } = await import("../src/offline/armazenamento");
    estado.naoAbre = true;
    expect(await esvaziarNovo("copias")).toBe("indisponivel");

    estado.naoAbre = false;
    expect(await esvaziarNovo("copias")).toBe("apagado");
  });

  it("FFN-T10-CA-24: banco que abre mas recusa o clear segue sendo falhou", async () => {
    const { esvaziar: esvaziarNovo } = await import("../src/offline/armazenamento");
    estado.recusar = true;

    expect(await esvaziarNovo("fila")).toBe("falhou");
  });
});
