/** FFN-T08-CA-01 / CA-04 / CA-05 / CA-06 / CA-07 / CA-12 — despesas por categoria x orçamento (FFN-B-043). */
import type { RelatorioCategoriaOrcamento } from "@famfinance/core";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Item = RelatorioCategoriaOrcamento["itens"][number];

/** Mesma regra do driver: inteiro, nulo sem limite ou com limite zero. */
const item = (
  categoriaId: string,
  nome: string,
  gastoCentavos: number,
  limiteCentavos: number | null,
  arquivada = false,
): Item => ({
  categoriaId,
  nome,
  arquivada,
  limiteCentavos,
  gastoCentavos,
  percentual:
    limiteCentavos === null || limiteCentavos === 0
      ? null
      : Math.floor((gastoCentavos * 100) / limiteCentavos),
});

const relatorio = (mes: string, itens: Item[]): RelatorioCategoriaOrcamento => ({ mes, itens });

async function abrir(page: Page, porMes: Record<string, RelatorioCategoriaOrcamento>) {
  const pedidos: string[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", (rota) => {
    const url = new URL(rota.request().url());
    if (url.pathname === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (url.pathname === "/api/v1/relatorios/categoria-orcamento") {
      const mes = url.searchParams.get("mes") ?? "";
      pedidos.push(mes);
      return rota.fulfill({ json: porMes[mes] ?? relatorio(mes, []) });
    }
    return rota.fulfill({ status: 404 });
  });
  await page.goto("/relatorios");
  await expect(page.getByRole("heading", { level: 1, name: "Relatórios" })).toBeVisible();
  return { pedidos };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const barras = (page: Page) => page.getByRole("list", { name: "Gastos por categoria" });
const linhaDaTabela = (page: Page, nome: string) =>
  page.getByRole("table").getByRole("row").filter({ hasText: nome });

test("FFN-T08-CA-01: tabela e gráfico mostram gasto, limite e porcentagem", async ({ page }) => {
  await abrir(page, {
    "2026-12": relatorio("2026-12", [
      item("mercado", "Mercado", 120_000, 150_000),
      item("lazer", "Lazer", 30_000, 100_000),
    ]),
  });

  await expect(page.getByRole("table", { name: /Despesas por categoria/ })).toBeVisible();
  await expect(page.getByRole("columnheader")).toHaveText([
    "Categoria",
    "Gasto",
    "Limite",
    "%",
    "Situação",
  ]);
  await expect(linhaDaTabela(page, "Mercado")).toContainText("R$ 1.200,00");
  await expect(linhaDaTabela(page, "Mercado")).toContainText("R$ 1.500,00");
  await expect(linhaDaTabela(page, "Mercado")).toContainText("80%");
  await expect(
    page.getByRole("img", { name: /^Mercado: R\$ 1\.200,00 de R\$ 1\.500,00, 80%/ }),
  ).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T08-CA-04: sem limite aparece só com o gasto; limite sem gasto mostra 0%", async ({
  page,
}) => {
  await abrir(page, {
    "2026-12": relatorio("2026-12", [
      item("mercado", "Mercado", 50_000, null),
      item("lazer", "Lazer", 0, 40_000),
    ]),
  });

  const mercado = linhaDaTabela(page, "Mercado");
  await expect(mercado).toContainText("R$ 500,00");
  await expect(mercado).toContainText("sem limite");
  await expect(mercado).not.toContainText("%");
  await expect(page.getByRole("img", { name: "Mercado: R$ 500,00, sem limite" })).toBeVisible();

  const lazer = linhaDaTabela(page, "Lazer");
  await expect(lazer).toContainText("R$ 0,00");
  await expect(lazer).toContainText("0%");
  await expect(page.getByRole("img", { name: /^Lazer: R\$ 0,00 de R\$ 400,00, 0%/ })).toBeVisible();
});

test("FFN-T08-CA-05: 79% sem aviso; 80% e 100% perto do limite; 101% estourou", async ({
  page,
}) => {
  await abrir(page, {
    "2026-12": relatorio("2026-12", [
      item("a", "Alfa", 79_000, 100_000),
      item("b", "Beta", 80_000, 100_000),
      item("c", "Gama", 100_000, 100_000),
      item("d", "Delta", 101_000, 100_000),
    ]),
  });

  const tabela = page.getByRole("table");
  await expect(linhaDaTabela(page, "Alfa")).toContainText("79%");
  await expect(linhaDaTabela(page, "Alfa")).not.toContainText(/perto do limite|estourou/);
  for (const [nome, pct] of [
    ["Beta", "80%"],
    ["Gama", "100%"],
  ]) {
    await expect(linhaDaTabela(page, nome ?? "")).toContainText(pct ?? "");
    await expect(linhaDaTabela(page, nome ?? "")).toContainText("perto do limite");
    await expect(
      linhaDaTabela(page, nome ?? "").locator('[aria-hidden="true"]', { hasText: "⚠" }),
    ).toHaveCount(1);
  }
  await expect(linhaDaTabela(page, "Delta")).toContainText("101%");
  await expect(linhaDaTabela(page, "Delta")).toContainText("estourou");
  await expect(
    linhaDaTabela(page, "Delta").locator('[aria-hidden="true"]', { hasText: "✕" }),
  ).toHaveCount(1);
  await expect(tabela.getByText("estourou")).toHaveCount(1);
  await expect(page.getByRole("img", { name: /^Alfa: .*79%$/ })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Beta: .*80%, perto do limite$/ })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Delta: .*101%, estourou$/ })).toBeVisible();
  await expect(page.getByText("4 categorias; 2 perto do limite; 1 acima do limite")).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T08-CA-06: mês sem dados mostra o estado vazio", async ({ page }) => {
  const { pedidos } = await abrir(page, { "2026-12": relatorio("2026-12", []) });

  await expect(page.getByText("Ainda não há dados neste período.")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await semViolacoesSerias(page);

  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect.poll(() => pedidos).toContain("2026-11");
});

test("FFN-T08-CA-07: o filho vê que a área é só para adultos", async ({ page }) => {
  await page.route("**/api/v1/**", (rota) =>
    new URL(rota.request().url()).pathname === "/api/v1/eu"
      ? rota.fulfill({ json: { usuarioId: "u2", papel: "filho", flags: [] } })
      : rota.fulfill({ status: 403 }),
  );
  await page.goto("/relatorios");

  await expect(page.getByText("Esta área é só para adultos.")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await semViolacoesSerias(page);
});

test("FFN-T08-CA-07: o adulto cuja leitura volta 403 também vê o aviso", async ({ page }) => {
  await page.route("**/api/v1/**", (rota) =>
    new URL(rota.request().url()).pathname === "/api/v1/eu"
      ? rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } })
      : rota.fulfill({ status: 403 }),
  );
  await page.goto("/relatorios");
  await expect(page.getByText("Esta área é só para adultos.")).toBeVisible();
});

test("FFN-T08-CA-12: a tabela traz os mesmos números do gráfico e as barras têm rótulo", async ({
  page,
}, info) => {
  const itens = [
    item("c1", "Mercado", 120_000, 150_000),
    item("c2", "Moradia", 110_000, 100_000),
    item("c3", "Lazer", 30_000, null),
    item("c4", "Saúde", 20_000, 80_000),
    item("c5", "Transporte", 15_000, 40_000),
    item("c6", "Educação", 10_000, 30_000),
    item("c7", "Pets", 5_000, 10_000),
  ];
  await abrir(page, { "2026-12": relatorio("2026-12", itens) });

  const rotulos = barras(page).getByRole("img");
  // No celular só as 5 maiores no gráfico; a tabela traz todas.
  await expect(rotulos).toHaveCount(info.project.name === "mobile" ? 5 : 7);
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(8);

  for (const i of itens.slice(0, 5)) {
    const rotulo = await rotulos
      .filter({ hasText: "" })
      .evaluateAll(
        (els, nome) =>
          els.map((e) => e.getAttribute("aria-label") ?? "").find((r) => r.startsWith(`${nome}:`)),
        i.nome,
      );
    expect(rotulo).toBeTruthy();
    const linha = linhaDaTabela(page, i.nome);
    // Cada número do rótulo está na linha da tabela.
    for (const valor of (rotulo ?? "").match(/R\$ [\d.]+,\d{2}|\d+%/g) ?? []) {
      await expect(linha).toContainText(valor);
    }
  }
  await semViolacoesSerias(page);
});

test("FFN-12: o relatório cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, {
    "2026-12": relatorio("2026-12", [
      item("mercado", "Mercado com um nome bem comprido de categoria", 120_000, 150_000),
    ]),
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const alturas = await page
    .getByRole("button")
    .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
  expect(Math.min(...alturas)).toBeGreaterThanOrEqual(44);
});

test("FFN-T08-CA-01: erro ao gerar permite tentar de novo", async ({ page }) => {
  let falhou = true;
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    return falhou
      ? rota.fulfill({ status: 500 })
      : rota.fulfill({
          json: relatorio("2026-12", [item("mercado", "Mercado", 1_000, 2_000)]),
        });
  });
  await page.goto("/relatorios");

  await expect(page.getByText("Não conseguimos gerar o relatório.")).toBeVisible();
  await semViolacoesSerias(page);
  falhou = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("table")).toBeVisible();
});

test("FFN-T08-CA-01: sem internet, avisa que o relatório pode estar desatualizado", async ({
  page,
  context,
}) => {
  await abrir(page, {
    "2026-12": relatorio("2026-12", [item("mercado", "Mercado", 1_000, 2_000)]),
  });
  await context.setOffline(true);

  await expect(
    page.getByText("Sem internet. Este relatório pode estar desatualizado."),
  ).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
});
