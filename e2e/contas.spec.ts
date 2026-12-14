/** FFN-RF-001 / FFN-T07-CA-01 — tela de contas. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Conta = Record<string, unknown> & { id: string; arquivadaEm: string | null };

const conta = (id: string, dados: Record<string, unknown>): Conta => ({
  id,
  banco: null,
  finalConta: null,
  saldoInicialCentavos: 0,
  saldoCentavos: 0,
  arquivadaEm: null,
  ...dados,
});

const CARTAO = conta("c1", {
  nome: "Cartão da casa",
  tipo: "cartao",
  banco: "itau",
  finalConta: "1234",
  saldoInicialCentavos: -32050,
  saldoCentavos: -32050,
});

/** API simulada com memória; os contratos dela são testados em apps/api/test. */
async function abrir(page: Page, iniciais: Conta[] = [], falhas: number[] = []) {
  let contas = [...iniciais];
  const enviados: { metodo: string; caminho: string; chave: string | undefined; corpo: unknown }[] =
    [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });

  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.pathname === "/api/v1/eu") {
      return rota.fulfill({
        json: { usuarioId: "u1", familiaId: "f1", papel: "adulto", flags: [] },
      });
    }
    if (pedido.method() === "GET") {
      const todas = url.searchParams.get("arquivadas") === "true";
      return rota.fulfill({
        json: {
          contas: contas.filter((c) => todas || c.arquivadaEm === null),
          valorPoupadoMesCentavos: 0,
        },
      });
    }
    const corpo = pedido.postDataJSON() as Record<string, unknown>;
    const chave = pedido.headers()["idempotency-key"];
    enviados.push({ metodo: pedido.method(), caminho: url.pathname, chave, corpo });
    const falha = falhas.shift();
    if (falha !== undefined) return rota.fulfill({ status: falha });

    if (pedido.method() === "POST") {
      const nova = conta(chave ?? "", { ...corpo, saldoCentavos: corpo.saldoInicialCentavos });
      contas.push(nova);
      return rota.fulfill({ status: 201, json: nova });
    }
    const id = url.pathname.split("/").pop();
    const { arquivada, ...campos } = corpo;
    contas = contas.map((c) =>
      c.id !== id
        ? c
        : {
            ...c,
            ...campos,
            arquivadaEm: arquivada === undefined ? c.arquivadaEm : arquivada ? "2026-12-07" : null,
          },
    );
    return rota.fulfill({ json: contas.find((c) => c.id === id) });
  });

  await page.goto("/contas");
  return { enviados, violacoes };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const semRolagemHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const formulario = (page: Page) => page.getByRole("dialog");
const salvar = (page: Page) => formulario(page).getByRole("button", { name: "Salvar" }).click();

test("FFN-T07-CA-01: cadastrar a primeira conta de investimento", async ({ page }) => {
  const { enviados, violacoes } = await abrir(page);
  await expect(page.getByText("Cadastre sua primeira conta.")).toBeVisible();

  const nova = page.getByRole("button", { name: "Nova conta" });
  await nova.click();
  await formulario(page).getByLabel("Nome").fill("CDB Caixa");
  await formulario(page).getByLabel("Tipo").selectOption("investimento");
  await formulario(page).getByLabel("Banco").selectOption("caixa");
  await formulario(page).getByLabel("Saldo inicial (R$)").fill("16.000");
  await semViolacoesSerias(page);
  await salvar(page);

  await expect(page.getByText("Conta salva.")).toBeVisible();
  await expect(formulario(page)).toHaveCount(0);
  await expect(nova).toBeFocused();
  await expect(page.getByRole("heading", { name: "Reservas" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "CDB Caixa" })).toContainText(
    "R$ 16.000,00",
  );
  await expect(page.getByText("Total das contas")).toContainText("R$ 16.000,00");
  expect(enviados).toEqual([
    {
      metodo: "POST",
      caminho: "/api/v1/contas",
      chave: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/) as unknown,
      corpo: {
        nome: "CDB Caixa",
        tipo: "investimento",
        banco: "caixa",
        finalConta: null,
        saldoInicialCentavos: 1_600_000,
      },
    },
  ]);
  await semViolacoesSerias(page);
  expect(violacoes).toEqual([]);
});

test("FFN-T07: campos inválidos são apontados e nada é enviado", async ({ page }) => {
  const { enviados } = await abrir(page);
  await page.getByRole("button", { name: "Nova conta" }).click();
  await formulario(page).getByLabel("4 últimos dígitos (opcional)").fill("12a");
  await formulario(page).getByLabel("Saldo inicial (R$)").fill("45.90");
  await salvar(page);

  await expect(formulario(page).getByText("Dê um nome à conta.")).toBeVisible();
  await expect(formulario(page).getByText("Informe os 4 dígitos ou deixe vazio.")).toBeVisible();
  await expect(formulario(page).getByText("Use o formato 1.234,56.")).toBeVisible();
  await expect(formulario(page).getByLabel("Nome")).toBeFocused();
  expect(enviados).toEqual([]);
});

test("FFN-RF-001: no cartão o saldo já entra como dívida", async ({ page }) => {
  const { enviados } = await abrir(page);
  await page.getByRole("button", { name: "Nova conta" }).click();
  await formulario(page).getByLabel("Nome").fill("Cartão");
  await formulario(page).getByLabel("Tipo").selectOption("cartao");
  await expect(formulario(page).getByLabel("Estou devendo este valor")).toBeChecked();
  await formulario(page).getByLabel("Saldo inicial (R$)").fill("320,50");
  await salvar(page);

  await expect(page.getByRole("listitem").filter({ hasText: "Cartão" })).toContainText("devendo");
  expect(enviados[0]?.corpo).toMatchObject({ saldoInicialCentavos: -32050 });
});

test("FFN-RF-001: editar mostra os dados atuais e não muda o tipo", async ({ page }) => {
  const { enviados } = await abrir(page, [CARTAO]);
  await page.getByRole("button", { name: "Editar Cartão da casa" }).click();

  await expect(formulario(page).getByLabel("Saldo inicial (R$)")).toHaveValue("320,50");
  await expect(formulario(page).getByLabel("Tipo")).toBeDisabled();
  await formulario(page).getByLabel("Nome").fill("Cartão novo");
  await salvar(page);

  await expect(page.getByText("Cartão novo")).toBeVisible();
  expect(enviados).toMatchObject([
    {
      metodo: "PATCH",
      caminho: "/api/v1/contas/c1",
      corpo: { nome: "Cartão novo", finalConta: "1234", saldoInicialCentavos: -32050 },
    },
  ]);
  expect(enviados[0]?.corpo).not.toHaveProperty("tipo");
});

test("FFN-RF-001: arquivar tira da lista e dá para reativar", async ({ page }) => {
  await abrir(page, [CARTAO]);
  await page.getByRole("button", { name: "Arquivar Cartão da casa" }).click();

  await expect(page.getByText("Conta arquivada.")).toBeVisible();
  await expect(page.getByText("Cartão da casa")).toHaveCount(0);
  await page.getByLabel("Mostrar arquivadas").check();
  await page.getByRole("button", { name: "Reativar Cartão da casa" }).click();
  await expect(page.getByText("Conta reativada.")).toBeVisible();
});

test("FFN-T07: falha ao salvar mantém o formulário e repete a mesma chave", async ({ page }) => {
  const { enviados } = await abrir(page, [], [500]);
  await page.getByRole("button", { name: "Nova conta" }).click();
  await formulario(page).getByLabel("Nome").fill("Cofre");
  await salvar(page);

  await expect(formulario(page).getByText("Não conseguimos salvar.")).toBeVisible();
  await expect(formulario(page).getByLabel("Nome")).toHaveValue("Cofre");
  await salvar(page);

  await expect(page.getByText("Conta salva.")).toBeVisible();
  expect(enviados).toHaveLength(2);
  expect(enviados[0]?.chave).toBe(enviados[1]?.chave);
});

test("FFN-T07: sem internet, os saldos ficam só para leitura", async ({ page, context }) => {
  await abrir(page, [CARTAO]);
  await expect(page.getByText("Cartão da casa")).toBeVisible();

  await context.setOffline(true);

  await expect(page.getByText("Sem internet. Mostrando os saldos salvos.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Nova conta" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Editar Cartão da casa" })).toBeDisabled();
});

test("FFN-T07: erro ao carregar permite tentar de novo", async ({ page }) => {
  let vezes = 0;
  await page.route("**/api/v1/**", (rota) => {
    if (new URL(rota.request().url()).pathname === "/api/v1/eu") {
      return rota.fulfill({
        json: { usuarioId: "u1", familiaId: "f1", papel: "adulto", flags: [] },
      });
    }
    return ++vezes === 1
      ? rota.fulfill({ status: 500 })
      : rota.fulfill({ json: { contas: [CARTAO], valorPoupadoMesCentavos: 0 } });
  });
  await page.goto("/contas");

  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByText("Cartão da casa")).toBeVisible();
});

test("FFN-12: lista e formulário cabem em 320 px", async ({ page }) => {
  await abrir(page, [CARTAO]);
  await expect(page.getByText("Cartão da casa")).toBeVisible();
  expect(await semRolagemHorizontal(page)).toBe(true);

  await page.setViewportSize({ width: 320, height: 640 });
  expect(await semRolagemHorizontal(page)).toBe(true);
  await page.getByRole("button", { name: "Nova conta" }).click();
  expect(await semRolagemHorizontal(page)).toBe(true);
});
