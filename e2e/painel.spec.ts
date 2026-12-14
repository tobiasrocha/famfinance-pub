/** FFN-RF-020 / FFN-T01 — painel do mês. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const CONTAS = [{ id: "c1", nome: "Conta da casa", arquivadaEm: null }];

const vencimento = (id: string, dados: Record<string, unknown>) => ({
  id,
  tipo: "despesa",
  descricao: "Escola",
  valorCentavos: 120_000,
  vencimento: "2026-12-10",
  atrasado: false,
  ...dados,
});

const VENCIMENTOS = [
  vencimento("a", { descricao: "Luz", vencimento: "2025-11-30", atrasado: true }),
  vencimento("b", {}),
  vencimento("c", { tipo: "receita", descricao: "Aluguel recebido", valorCentavos: 90_000 }),
];

const painel = (mes: string, vencimentos = VENCIMENTOS) => ({
  mes,
  atualizadoEm: "2026-12-08T21:40:00.000Z",
  saldoContasCentavos: 1_248_000,
  previsto: { receitasCentavos: 500_000, despesasCentavos: mes === "2026-12" ? 320_000 : 0 },
  pago: { receitasCentavos: 700_000, despesasCentavos: 210_000 },
  vencimentos,
});

interface Opcoes {
  contas?: typeof CONTAS;
  vencimentos?: typeof VENCIMENTOS;
  /** Status de erro do painel, na ordem das chamadas; `0` responde normal. */
  falhas?: number[];
}

async function abrir(page: Page, { contas = CONTAS, vencimentos, falhas = [] }: Opcoes = {}) {
  const meses: string[] = [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
  // 8 de dezembro em São Paulo.
  await page.clock.setFixedTime(new Date("2026-12-08T22:00:00Z"));

  await page.route("**/api/v1/**", (rota) => {
    const url = new URL(rota.request().url());
    switch (url.pathname) {
      case "/api/v1/eu":
        return rota.fulfill({
          json: { usuarioId: "u1", familiaId: "f1", papel: "adulto", flags: [] },
        });
      case "/api/v1/contas":
        return rota.fulfill({ json: { contas } });
      case "/api/v1/categorias":
        return rota.fulfill({ json: [] });
      case "/api/v1/painel": {
        const mes = url.searchParams.get("mes") ?? "";
        meses.push(mes);
        const falha = falhas.shift();
        return falha
          ? rota.fulfill({ status: falha })
          : rota.fulfill({ json: painel(mes, vencimentos) });
      }
      default: {
        // A lista de lançamentos, com o segundo vencimento só na segunda página.
        const item = (id: string, descricao: string) => ({
          id,
          tipo: "despesa",
          estado: "previsto",
          contaId: "c1",
          categoriaId: null,
          descricao,
          valorCentavos: 120_000,
          vencimento: "2026-12-10",
          pagoEm: null,
          jurosDescontoCentavos: 0,
        });
        return rota.fulfill({
          json: url.searchParams.has("cursor")
            ? { itens: [item("b", "Escola")], proximoCursor: null }
            : { itens: [item("z", "Outro")], proximoCursor: "x" },
        });
      }
    }
  });

  await page.goto("/");
  return { meses, violacoes };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const semRolagemHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const cartao = (page: Page, nome: string) => page.getByRole("region", { name: nome });
const vencimentos = (page: Page) => cartao(page, "Atrasados e próximos 7 dias");
const mes = (page: Page, nome: string) => page.getByRole("heading", { level: 2, name: nome });

test("FFN-T01-CA-01: saldo, previstos, pagos e vencimentos do mês", async ({ page }) => {
  const { meses, violacoes } = await abrir(page);

  await expect(mes(page, "Dezembro de 2026")).toBeVisible();
  await expect(cartao(page, "Saldo das contas")).toContainText("R$ 12.480,00");
  await expect(cartao(page, "Previsto no mês")).toContainText("A receberR$ 5.000,00");
  await expect(cartao(page, "Previsto no mês")).toContainText("A pagarR$ 3.200,00");
  await expect(cartao(page, "Pago no mês")).toContainText("RecebidoR$ 7.000,00");
  await expect(cartao(page, "Pago no mês")).toContainText("PagoR$ 2.100,00");

  const itens = vencimentos(page).getByRole("listitem");
  await expect(itens).toHaveCount(3);
  await expect(itens.nth(0)).toContainText("Luz");
  await expect(itens.nth(0)).toContainText("30/11/2025 · atrasado");
  await expect(itens.nth(1)).toContainText("10/12");
  await expect(itens.nth(1)).toContainText("-R$ 1.200,00");
  await expect(itens.nth(1)).not.toContainText("atrasado");
  await expect(itens.nth(2)).toContainText("+R$ 900,00");
  await expect(page.getByText("Atualizado hoje às 18:40.")).toBeVisible();

  expect(meses).toEqual(["2026-12"]);
  expect(await semRolagemHorizontal(page)).toBe(true);
  await semViolacoesSerias(page);
  expect(violacoes).toEqual([]);
});

test("FFN-T01: botões e setas trocam o mês", async ({ page }) => {
  await abrir(page);
  await expect(cartao(page, "Previsto no mês")).toContainText("R$ 3.200,00");

  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(mes(page, "Janeiro de 2027")).toBeVisible();
  await expect(cartao(page, "Previsto no mês")).toContainText("A pagarR$ 0,00");

  await page.keyboard.press("ArrowLeft");
  await expect(mes(page, "Dezembro de 2026")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(mes(page, "Novembro de 2026")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(mes(page, "Dezembro de 2026")).toBeVisible();
});

test("FFN-T01: tocar no vencimento abre o lançamento", async ({ page }) => {
  await abrir(page);
  await vencimentos(page)
    .getByRole("link", { name: /Escola/ })
    .click();

  await expect(page.getByRole("heading", { level: 1, name: "Lançamentos" })).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel("Descrição (opcional)")).toHaveValue("Escola");
  await expect(page).toHaveURL(/\/lancamentos$/);

  await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("FFN-T01: sem conta, o painel orienta a cadastrar uma", async ({ page }) => {
  await abrir(page, { contas: [] });

  await expect(page.getByText("Comece cadastrando uma conta.")).toBeVisible();
  await expect(cartao(page, "Saldo das contas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lançar despesa" })).toBeVisible();
  await semViolacoesSerias(page);
  await page.getByRole("link", { name: "Cadastrar conta" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contas" })).toBeVisible();
});

test("FFN-T01: sem nada a vencer", async ({ page }) => {
  await abrir(page, { vencimentos: [] });

  await expect(vencimentos(page)).toContainText("Nada vence nos próximos 7 dias.");
});

test("FFN-T01: erro permite tentar de novo", async ({ page }) => {
  await abrir(page, { falhas: [500] });

  await expect(page.getByText("Não conseguimos atualizar agora.")).toBeVisible();
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(cartao(page, "Saldo das contas")).toBeVisible();
  await expect(page.getByText("Não conseguimos atualizar agora.")).toHaveCount(0);
});

test("FFN-T01: erro mantém na tela o que já tinha sido visto", async ({ page }) => {
  await abrir(page, { falhas: [0, 0, 500] });
  await expect(cartao(page, "Previsto no mês")).toContainText("R$ 3.200,00");
  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(cartao(page, "Previsto no mês")).toContainText("A pagarR$ 0,00");

  await page.getByRole("button", { name: "Mês anterior" }).click();

  await expect(page.getByText("Não conseguimos atualizar agora.")).toBeVisible();
  await expect(cartao(page, "Previsto no mês")).toContainText("R$ 3.200,00");
});

test("FFN-T01: sem internet, avisa de quando são os dados", async ({ page, context }) => {
  await abrir(page);
  await expect(cartao(page, "Saldo das contas")).toBeVisible();

  await context.setOffline(true);

  await expect(page.getByText("Sem internet. Mostrando os dados de hoje às 18:40.")).toBeVisible();
  await expect(cartao(page, "Saldo das contas")).toContainText("R$ 12.480,00");
  // Lançar continua valendo: a despesa vai para a fila (offline.spec.ts).
  await expect(page.getByRole("button", { name: "Lançar despesa" })).toBeEnabled();
});

test("FFN-12: colunas por tamanho de tela e botão fixo no celular", async ({ page }, info) => {
  await abrir(page);
  const caixa = async (nome: string) => (await cartao(page, nome).boundingBox())!;
  await expect(cartao(page, "Saldo das contas")).toBeVisible();
  const [saldo, previsto, pago, lista] = [
    await caixa("Saldo das contas"),
    await caixa("Previsto no mês"),
    await caixa("Pago no mês"),
    await caixa("Atrasados e próximos 7 dias"),
  ];
  const botao = (await page.getByRole("button", { name: "Lançar despesa" }).boundingBox())!;

  if (info.project.name === "mobile") {
    expect(previsto.y).toBeGreaterThan(saldo.y);
    expect(pago.y).toBeGreaterThan(previsto.y);
    const menu = (await page.getByRole("navigation", { name: "Principal" }).boundingBox())!;
    expect(botao.y + botao.height).toBeLessThanOrEqual(menu.y);
    expect(botao.y).toBeGreaterThan(menu.y - 80);
    // A lista rola inteira para fora de baixo do botão.
    await page.mouse.wheel(0, 5_000);
    await expect
      .poll(async () => {
        const fim = await caixa("Atrasados e próximos 7 dias");
        return fim.y + fim.height <= botao.y;
      })
      .toBe(true);
  } else if (info.project.name === "tablet") {
    expect(lista.x).toBeGreaterThan(saldo.x + saldo.width - 1);
  } else {
    expect(previsto.y).toBe(saldo.y);
    expect(pago.y).toBe(saldo.y);
    await expect(page.getByText("Atalhos:")).toBeVisible();
  }
});

test("FFN-12: painel cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, {
    vencimentos: [vencimento("a", { descricao: "x".repeat(200), valorCentavos: 999_999_999 })],
  });
  await expect(vencimentos(page)).toContainText("xxx");

  expect(await semRolagemHorizontal(page)).toBe(true);
});
