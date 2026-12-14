/** FFN-T07-CA-03 / CA-04 / CA-07 — atualizar o saldo de uma reserva (FFN-B-029). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const conta = (id: string, nome: string, tipo: string, saldoCentavos: number) => ({
  id,
  nome,
  tipo,
  banco: null,
  finalConta: null,
  saldoInicialCentavos: saldoCentavos,
  saldoCentavos,
  arquivadaEm: null,
});

const NUBANK = conta("nubank", "Nubank", "corrente", 342_000);
const INVEST = conta("invest", "Tesouro", "investimento", 1_600_000);

type Corpo = { novoSaldoCentavos: number; data: string };

/** API simulada com memória; as regras são testadas em apps/api/test. */
async function abrir(page: Page, falhas: number[] = []) {
  const contas = [NUBANK, INVEST].map((c) => ({ ...c }));
  const enviados: { caminho: string; chave?: string; corpo: Corpo }[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));

  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (pedido.method() === "GET") {
      return rota.fulfill({ json: { contas, valorPoupadoMesCentavos: 0 } });
    }
    const chave = pedido.headers()["idempotency-key"];
    const corpo = pedido.postDataJSON() as Corpo;
    enviados.push({ caminho, ...(chave && { chave }), corpo });
    const falha = falhas.shift();
    if (falha !== undefined) return rota.fulfill({ status: falha });
    const reserva = contas[1];
    const rendimentoCentavos = corpo.novoSaldoCentavos - (reserva?.saldoCentavos ?? 0);
    if (reserva) reserva.saldoCentavos = corpo.novoSaldoCentavos;
    return rota.fulfill({
      status: 201,
      json: { id: chave, contaId: "invest", ...corpo, rendimentoCentavos },
    });
  });

  await page.goto("/contas");
  await expect(page.getByText("Total das contas")).toBeVisible();
  return { enviados };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const atualizar = (page: Page) => page.getByRole("button", { name: "Atualizar saldo" });
const janela = (page: Page) => page.getByRole("dialog");
const linha = (page: Page, nome: string) => page.getByRole("listitem").filter({ hasText: nome });
const salvar = (page: Page) => janela(page).getByRole("button", { name: "Salvar" }).click();

async function preencher(page: Page, valor: string) {
  await atualizar(page).click();
  await janela(page).getByLabel("Novo saldo (R$)").fill(valor);
}

test("FFN-T07-CA-03: rendimento positivo é mostrado e registrado", async ({ page }) => {
  const { enviados } = await abrir(page);
  await preencher(page, "16.120");

  await expect(janela(page).getByLabel("Conta")).toHaveValue("invest");
  await expect(janela(page).getByText("Saldo atual: R$ 16.000,00")).toBeVisible();
  await expect(janela(page).getByText("Rendimento: +R$ 120,00")).toBeVisible();
  await semViolacoesSerias(page);
  await salvar(page);

  await expect(page.getByText("Saldo atualizado. Rendimento de R$ 120,00.")).toBeVisible();
  await expect(linha(page, "Tesouro")).toContainText("R$ 16.120,00");
  expect(enviados).toEqual([
    {
      caminho: "/api/v1/contas/invest/ajustes",
      chave: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/) as unknown,
      corpo: { novoSaldoCentavos: 1_612_000, data: "2026-12-08" },
    },
  ]);
  await semViolacoesSerias(page);
});

test("FFN-T07-CA-04: queda de valor mostra o sinal", async ({ page }) => {
  await abrir(page);
  await preencher(page, "15.900");
  await expect(janela(page).getByText("Rendimento: -R$ 100,00")).toBeVisible();
  await salvar(page);

  await expect(page.getByText("Saldo atualizado. Queda de R$ 100,00.")).toBeVisible();
  await expect(linha(page, "Tesouro")).toContainText("R$ 15.900,00");
});

test("FFN-T07-CA-07: saldo igual é recusado e a tecla A abre", async ({ page }) => {
  const { enviados } = await abrir(page);
  await expect(async () => {
    await page.keyboard.press("a");
    await expect(janela(page)).toBeVisible({ timeout: 500 });
  }).toPass();
  await janela(page).getByLabel("Novo saldo (R$)").fill("16.000");
  await salvar(page);

  await expect(janela(page).getByText("O saldo não mudou.")).toBeVisible();
  expect(enviados).toEqual([]);
});

test("FFN-T07: 409 pede para conferir o saldo", async ({ page }) => {
  await abrir(page, [409]);
  await preencher(page, "16.120");
  await salvar(page);
  await expect(janela(page).getByText("O saldo mudou. Confira e tente de novo.")).toBeVisible();
});

test("FFN-12: atualizar saldo cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  await preencher(page, "1.234.567,89");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
