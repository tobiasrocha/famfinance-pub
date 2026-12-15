/** FFN-T08-CA-02 / CA-12 / CA-15 — fluxo de caixa projetado de 6 meses (FFN-B-045). */
import AxeBuilder from "@axe-core/playwright";
import type { RelatorioFluxoProjetado } from "@famfinance/core";
import { expect, test, type Page } from "@playwright/test";

const fluxo: RelatorioFluxoProjetado = {
  saldoInicialCentavos: 300_000,
  meses: [
    { mes: "2026-12", receitasCentavos: 0, despesasCentavos: 420_000, saldoCentavos: -120_000 },
    { mes: "2027-01", receitasCentavos: 400_000, despesasCentavos: 50_000, saldoCentavos: 230_000 },
    { mes: "2027-02", receitasCentavos: 0, despesasCentavos: 50_000, saldoCentavos: 180_000 },
    { mes: "2027-03", receitasCentavos: 0, despesasCentavos: 50_000, saldoCentavos: 130_000 },
    { mes: "2027-04", receitasCentavos: 0, despesasCentavos: 0, saldoCentavos: 130_000 },
    { mes: "2027-05", receitasCentavos: 0, despesasCentavos: 0, saldoCentavos: 130_000 },
  ],
};

async function abrir(page: Page, corpo: object = fluxo) {
  const pedidos: string[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    pedidos.push(`${url.pathname}${url.search}`);
    if (url.pathname === "/api/v1/relatorios/fluxo-projetado") return rota.fulfill({ json: corpo });
    return rota.fulfill({ status: 404 });
  });
  await page.goto("/relatorios");
  await page.getByRole("button", { name: "Fluxo projetado" }).click();
  return { pedidos };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

test("FFN-T08-CA-02: o saldo projetado mês a mês aparece na tabela, sem seletor de mês", async ({
  page,
}) => {
  const { pedidos } = await abrir(page);

  const tabela = page.getByRole("table", { name: /Fluxo de caixa projetado/ });
  await expect(tabela.getByRole("columnheader")).toHaveText([
    "Mês",
    "Receitas",
    "Despesas",
    "Saldo",
    "Situação",
  ]);
  await expect(tabela.getByRole("row")).toHaveCount(7);
  await expect(tabela.getByRole("row").filter({ hasText: "Janeiro" })).toContainText("R$ 2.300,00");
  await expect(page.getByText(/Saldo de hoje R\$\s3\.000,00/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Mês anterior" })).toHaveCount(0);
  expect(pedidos).toContain("/api/v1/relatorios/fluxo-projetado");
  await semViolacoesSerias(page);
});

test("FFN-T08-CA-15: mês com saldo negativo mostra ícone e o texto saldo negativo", async ({
  page,
}) => {
  await abrir(page);

  const tabela = page.getByRole("table", { name: /Fluxo de caixa projetado/ });
  await expect(tabela.getByRole("row").filter({ hasText: "Dezembro" })).toContainText(
    "saldo negativo",
  );
  await expect(tabela.getByText("saldo negativo")).toHaveCount(1);
  await expect(
    page.getByRole("img", { name: /^Dezembro de 2026: .*, saldo negativo$/ }),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Saldo projetado mês a mês" })).toContainText(
    "saldo negativo",
  );
});

test("FFN-T08-CA-12: cada barra tem rótulo com o valor e cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  await expect(page.getByRole("img", { name: /^Janeiro de 2027: R\$\s2\.300,00$/ })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Saldo projetado mês a mês" }).getByRole("img"),
  ).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("FFN-T08-CA-02: sem previstos nem recorrências, a aba mostra o saldo parado", async ({
  page,
}) => {
  await abrir(page, {
    saldoInicialCentavos: 0,
    meses: fluxo.meses.map((m) => ({
      ...m,
      receitasCentavos: 0,
      despesasCentavos: 0,
      saldoCentavos: 0,
    })),
  });
  await expect(page.getByText("Nada previsto para os próximos 6 meses.")).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T08-CA-02: erro ao gerar permite tentar de novo", async ({ page }) => {
  let falhou = true;
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    return falhou ? rota.fulfill({ status: 500 }) : rota.fulfill({ json: fluxo });
  });
  await page.goto("/relatorios");
  await page.getByRole("button", { name: "Fluxo projetado" }).click();
  await expect(page.getByText("Não conseguimos gerar o relatório.")).toBeVisible();
  falhou = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("table")).toBeVisible();
});
