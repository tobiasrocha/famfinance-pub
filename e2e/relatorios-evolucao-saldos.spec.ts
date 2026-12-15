/** FFN-T08-CA-10 / CA-11 / CA-12 — evolução de 12 meses e saldos por conta (FFN-B-044). */
import AxeBuilder from "@axe-core/playwright";
import {
  ultimosMeses,
  type RelatorioEvolucao,
  type RelatorioSaldos,
} from "@famfinance/core";
import { expect, test, type Page } from "@playwright/test";

const evolucao: RelatorioEvolucao = {
  mes: "2026-12",
  meses: ultimosMeses("2026-12", 12).map((mes) => ({
    mes,
    receitasCentavos: mes === "2026-01" ? 500_000 : 0,
    despesasCentavos: mes === "2026-12" ? 80_000 : 0,
    poupadoCentavos: mes === "2026-12" ? -9_000 : 0,
  })),
};
const saldos: RelatorioSaldos = {
  contas: [
    { id: "cc", nome: "Conta corrente", tipo: "corrente", saldoCentavos: 100_000 },
    { id: "cartao", nome: "Cartão azul", tipo: "cartao", saldoCentavos: -40_000 },
    { id: "cofre", nome: "Cofrinho", tipo: "cofrinho", saldoCentavos: 51_200 },
  ],
  totalCentavos: 111_200,
};

async function abrir(page: Page, aba: string, corpo: { evolucao?: object; saldos?: object } = {}) {
  const pedidos: string[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    pedidos.push(`${url.pathname}${url.search}`);
    if (url.pathname === "/api/v1/relatorios/evolucao-12-meses") {
      return rota.fulfill({ json: corpo.evolucao ?? evolucao });
    }
    if (url.pathname === "/api/v1/relatorios/saldos") {
      return rota.fulfill({ json: corpo.saldos ?? saldos });
    }
    return rota.fulfill({ status: 404 });
  });
  await page.goto("/relatorios");
  await page.getByRole("button", { name: aba }).click();
  return { pedidos };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

test("FFN-T08-CA-10: 12 meses com zeros, valor poupado negativo e tabela equivalente", async ({
  page,
}) => {
  const { pedidos } = await abrir(page, "Evolução 12 meses");

  const tabela = page.getByRole("table", { name: /Receitas, despesas e valor poupado/ });
  await expect(tabela.getByRole("columnheader")).toHaveText([
    "Mês",
    "Receitas",
    "Despesas",
    "Poupado",
  ]);
  await expect(tabela.getByRole("row")).toHaveCount(13);
  await expect(tabela.getByRole("row").filter({ hasText: "Janeiro" })).toContainText("R$ 5.000,00");
  await expect(tabela.getByRole("row").filter({ hasText: "Junho" })).toContainText("R$ 0,00");
  await expect(tabela.getByRole("row").filter({ hasText: "Dezembro" })).toContainText(
    /-\s?R\$\s?90,00/,
  );
  await expect(page.getByRole("list", { name: "Evolução mês a mês" }).getByRole("img")).toHaveCount(
    36,
  );
  await expect(page.getByText(/12 meses, de Janeiro de 2026 a Dezembro de 2026/)).toBeVisible();
  expect(pedidos).toContain("/api/v1/relatorios/evolucao-12-meses?mes=2026-12");
  await semViolacoesSerias(page);

  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect.poll(() => pedidos).toContain("/api/v1/relatorios/evolucao-12-meses?mes=2026-11");
});

test("FFN-T08-CA-11: saldos com cartão negativo, total e sem seletor de mês", async ({ page }) => {
  await abrir(page, "Saldos");

  const tabela = page.getByRole("table", { name: /Saldo atual de cada conta/ });
  await expect(tabela.getByRole("row").filter({ hasText: "Cartão azul" })).toContainText(
    /-\s?R\$\s?400,00/,
  );
  await expect(tabela.getByRole("row").filter({ hasText: "Cofrinho" })).toContainText("R$ 512,00");
  await expect(tabela.getByRole("row").filter({ hasText: "Total" })).toContainText("R$ 1.112,00");
  await expect(page.getByRole("img", { name: /^Cartão azul: .*, negativo$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mês anterior" })).toHaveCount(0);
  await semViolacoesSerias(page);
});

test("FFN-T08-CA-11: sem contas, mostra o estado vazio", async ({ page }) => {
  await abrir(page, "Saldos", { saldos: { contas: [], totalCentavos: 0 } });
  await expect(page.getByText("Ainda não há dados neste período.")).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T08-CA-12: as barras têm rótulo com o valor e cabem em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, "Evolução 12 meses");
  await expect(
    page.getByRole("img", { name: "Dezembro de 2026, despesas: R$ 800,00" }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("FFN-T08-CA-10: erro ao gerar permite tentar de novo", async ({ page }) => {
  let falhou = true;
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    return falhou ? rota.fulfill({ status: 500 }) : rota.fulfill({ json: saldos });
  });
  await page.goto("/relatorios");
  await page.getByRole("button", { name: "Saldos" }).click();
  await expect(page.getByText("Não conseguimos gerar o relatório.")).toBeVisible();
  falhou = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("table")).toBeVisible();
});
