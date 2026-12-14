/** FFN-T02-CA-02 / FFN-T01-CA-03 — lançar e consultar sem internet (T-003.20). */
import { expect, test, type Page } from "@playwright/test";

type Operacao = { clientId: string };

async function abrir(page: Page) {
  const api = {
    usuarioId: "u1",
    /** A API não responde. */
    fora: false,
    /** Status do envio no lugar do sucesso. */
    erroNoEnvio: 0,
    enviados: [] as Operacao[][],
    /** Segura o próximo envio e, ao soltar, derruba-o. */
    segurar: undefined as Promise<void> | undefined,
  };
  await page.clock.install({ time: new Date("2026-12-08T21:40:00Z") });
  await page.route("**/api/v1/**", (rota) => {
    if (api.fora) return rota.abort("internetdisconnected");
    const caminho = new URL(rota.request().url()).pathname;
    const zero = { receitasCentavos: 0, despesasCentavos: 0 };
    const respostas: Record<string, unknown> = {
      "/api/v1/eu": { usuarioId: api.usuarioId, papel: "adulto", flags: [] },
      "/api/v1/contas": { contas: [{ id: "c1", nome: "Caixa", arquivadaEm: null }] },
      "/api/v1/categorias": [
        { id: "k1", nome: "Mercado", tipo: "despesa", paiId: null, arquivadaEm: null },
      ],
      "/api/v1/lancamentos": { itens: [{ id: "l1", categoriaId: "k1" }], proximoCursor: null },
      "/api/v1/painel": {
        mes: "2026-12",
        atualizadoEm: "2026-12-08T21:40:00.000Z",
        saldoContasCentavos: 1_248_000,
        previsto: zero,
        pago: zero,
        vencimentos: [],
      },
    };
    if (caminho !== "/api/v1/sync") return rota.fulfill({ json: respostas[caminho] });
    if (api.erroNoEnvio) return rota.fulfill({ status: api.erroNoEnvio });
    const { segurar } = api;
    if (segurar) {
      api.segurar = undefined;
      return segurar.then(() => rota.abort("internetdisconnected"));
    }
    const lote = rota.request().postDataJSON() as Operacao[];
    api.enviados.push(lote);
    return rota.fulfill({
      json: lote.map(({ clientId }) => ({ clientId, resultado: "aplicada" })),
    });
  });

  await page.goto("/");
  await expect(saldo(page)).toContainText("R$ 12.480,00");
  await expect
    .poll(() => guardados(page, "copias"))
    .toContain("/api/v1/lancamentos?tipo=despesa&estado=pago");
  return api;
}

/** As chaves guardadas no aparelho. */
const guardados = (page: Page, loja: "copias" | "fila") =>
  page.evaluate(
    (nome) =>
      new Promise<string[]>((resolver) => {
        const pedido = indexedDB.open("famfinance");
        pedido.onsuccess = () => {
          const chaves = pedido.result.transaction(nome).objectStore(nome).getAllKeys();
          chaves.onsuccess = () => resolver(chaves.result.map(String));
        };
      }),
    loja,
  );

const saldo = (page: Page) => page.getByRole("region", { name: "Saldo das contas" });
const selo = (page: Page) => page.getByText("Aguardando envio");

async function lancar(page: Page) {
  await page.getByRole("button", { name: "Lançar despesa" }).click();
  const folha = page.getByRole("dialog");
  await folha.getByLabel("Valor (R$)").fill("20,00");
  await folha.getByRole("button", { name: "Mercado" }).click();
  await folha.getByRole("button", { name: "Salvar" }).click();
}

test("FFN-T02-CA-02: sem internet fica na fila e é enviada uma única vez", async ({
  page,
  context,
}) => {
  const api = await abrir(page);
  api.fora = true;
  await context.setOffline(true);

  await lancar(page);

  await expect(selo(page)).toBeVisible();
  await expect(
    page.getByText("Salvo no aparelho. Enviaremos quando houver internet."),
  ).toBeVisible();
  await page.clock.runFor(10_000);

  api.fora = false;
  await context.setOffline(false);

  await expect(selo(page)).toHaveCount(0);
  await page.clock.runFor(10 * 60_000);
  expect(api.enviados).toHaveLength(1);
  expect(await guardados(page, "fila")).toEqual([]);
});

test("FFN-T02-CA-02: a internet volta durante um envio que falha", async ({ page }) => {
  const api = await abrir(page);
  let soltar = () => {};
  api.segurar = new Promise<void>((resolver) => (soltar = resolver));
  await lancar(page);
  await page.clock.runFor(5000);

  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  soltar();

  // Na hora, sem esperar a nova tentativa programada (5 s).
  await expect.poll(() => api.enviados.length, { timeout: 3000 }).toBe(1);
  await expect(selo(page)).toHaveCount(0);
});

test("FFN-T01-CA-03: reaberto sem a API, mostra a cópia e mantém a fila", async ({ page }) => {
  const api = await abrir(page);
  api.fora = true;
  await lancar(page);
  await expect.poll(() => guardados(page, "fila")).toHaveLength(1);
  const [chave] = await guardados(page, "fila");

  await page.reload();

  await expect(saldo(page)).toContainText("R$ 12.480,00");
  await expect(selo(page)).toBeVisible();

  api.fora = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();

  await expect(selo(page)).toHaveCount(0);
  expect(api.enviados.map((lote) => lote.map((o) => o.clientId))).toEqual([[chave]]);
});

test("FFN-ADR-012: sessão vencida pede novo login sem perder a fila", async ({ page }) => {
  const api = await abrir(page);
  api.erroNoEnvio = 401;
  await lancar(page);
  await page.clock.runFor(5000);

  await expect(page.getByText("Entre de novo para enviar.")).toBeVisible();
  const [chave] = await guardados(page, "fila");

  api.erroNoEnvio = 0;
  await page.getByRole("button", { name: "Entrar de novo" }).click();

  await expect.poll(() => api.enviados.length).toBe(1);
  expect(api.enviados[0]?.[0]?.clientId).toBe(chave);
});

test("FFN-ADR-012: outra pessoa não vê a cópia nem envia a fila", async ({ page }) => {
  const api = await abrir(page);
  api.erroNoEnvio = 500;
  await lancar(page);
  await page.clock.runFor(5000);
  await expect(selo(page)).toBeVisible();

  // Uma marca da cópia de quem saiu.
  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect.poll(() => guardados(page, "copias")).toContain("/api/v1/painel?mes=2027-01");
  api.usuarioId = "u2";
  api.erroNoEnvio = 0;
  await page.reload();

  await expect(saldo(page)).toBeVisible();
  await expect.poll(() => guardados(page, "copias")).not.toContain("/api/v1/painel?mes=2027-01");
  await expect(selo(page)).toHaveCount(0);
  await page.clock.runFor(10 * 60_000);
  expect(api.enviados).toEqual([]);
  expect(await guardados(page, "fila")).toHaveLength(1);
});
