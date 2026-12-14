/** FFN-ADR-009 — o que o service worker intercepta e guarda (T-003.19). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

const ORIGEM = "https://app.example";
const CODIGO = readFileSync(join(__dirname, "../../../web/src/pwa/sw.js"), "utf-8")
  .replace("__VERSAO__", "teste")
  .replace("__ARQUIVOS__", JSON.stringify(["/", "/assets/app.js"]));

type Resposta = { ok: boolean; redirected: boolean; de: string };
type Evento = {
  request?: { url: string; method: string; mode: string };
  waitUntil: (promessa: Promise<unknown>) => void;
  respondWith: (promessa: Promise<unknown>) => void;
};

/** Executa o service worker com rede e armazenamento de mentira. */
function carregar(rede: (caminho: string) => Promise<Resposta>) {
  const ouvintes = new Map<string, (evento: Evento) => void>();
  const guardados = new Map<string, unknown>();
  const apagados: string[] = [];
  runInNewContext(CODIGO, {
    URL,
    fetch: (pedido: string | { url: string }) =>
      rede(typeof pedido === "string" ? pedido : new URL(pedido.url).pathname),
    caches: {
      open: () =>
        Promise.resolve({
          put: (caminho: string, resposta: unknown) => {
            guardados.set(caminho, resposta);
            return Promise.resolve();
          },
        }),
      match: (caminho: string) => Promise.resolve(guardados.get(caminho)),
      keys: () => Promise.resolve(["famfinance-antiga", "famfinance-teste", "outra"]),
      delete: (nome: string) => {
        apagados.push(nome);
        return Promise.resolve(true);
      },
    },
    self: {
      location: { origin: ORIGEM },
      addEventListener: (tipo: string, ouvinte: (evento: Evento) => void) =>
        ouvintes.set(tipo, ouvinte),
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
    },
  });

  const disparar = (tipo: string, request?: Evento["request"]) => {
    const respostas: Promise<unknown>[] = [];
    const esperas: Promise<unknown>[] = [];
    ouvintes.get(tipo)?.({
      ...(request && { request }),
      waitUntil: (promessa) => esperas.push(promessa),
      respondWith: (promessa) => respostas.push(promessa),
    });
    return { resposta: respostas[0], espera: Promise.all(esperas) };
  };
  const pedir = (caminho: string, mode = "cors", method = "GET") =>
    disparar("fetch", { url: new URL(caminho, ORIGEM).href, method, mode }).resposta;

  return { disparar, pedir, guardados, apagados };
}

const daRede = (de: string) => Promise.resolve({ ok: true, redirected: false, de });
const semRede = () => Promise.reject(new Error("offline"));

describe("FFN-ADR-009 — service worker", () => {
  it.each([
    ["a API", "/api/v1/painel", "cors", "GET"],
    ["a navegação para a API", "/api/v1/eu", "navigate", "GET"],
    ["o login do Access", "/cdn-cgi/access/logout", "navigate", "GET"],
    ["uma gravação", "/assets/app.js", "cors", "POST"],
    ["outro endereço", "https://outro.example/assets/app.js", "cors", "GET"],
    ["um arquivo fora da casca", "/assets/outro.js", "cors", "GET"],
  ])("FFN-ADR-009: não intercepta %s", (_caso, caminho, mode, method) => {
    const { pedir } = carregar(() => daRede("rede"));

    expect(pedir(caminho, mode, method)).toBeUndefined();
  });

  it("FFN-ADR-009: a navegação usa a rede enquanto houver", async () => {
    const { pedir } = carregar(() => daRede("rede"));

    await expect(pedir("/contas", "navigate")).resolves.toMatchObject({ de: "rede" });
  });

  it("FFN-ADR-009: sem rede, a navegação abre a casca guardada", async () => {
    let ligada = true;
    const { disparar, pedir } = carregar((caminho) => (ligada ? daRede(caminho) : semRede()));
    await disparar("install").espera;
    ligada = false;

    await expect(pedir("/contas", "navigate")).resolves.toMatchObject({ de: "/" });
    await expect(pedir("/assets/app.js")).resolves.toMatchObject({ de: "/assets/app.js" });
  });

  it.each([
    ["redirecionamento", { ok: true, redirected: true, de: "login" }],
    ["erro", { ok: false, redirected: false, de: "erro" }],
  ])("FFN-ADR-009: não guarda %s", async (_caso, resposta) => {
    const { disparar, guardados } = carregar(() => Promise.resolve(resposta));

    await expect(disparar("install").espera).rejects.toThrow();

    expect(guardados.size).toBe(0);
  });

  it("FFN-ADR-009: ao ativar, apaga só as cópias antigas do app", async () => {
    const { disparar, apagados } = carregar(() => daRede("rede"));

    await disparar("activate").espera;

    expect(apagados).toEqual(["famfinance-antiga"]);
  });
});
