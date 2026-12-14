/** FFN-RF-002 / FFN-T03 — lista do mês e criação. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Item = Record<string, unknown> & { id: string; vencimento: string };

const item = (id: string, dados: Record<string, unknown>): Item => ({
  id,
  tipo: "despesa",
  estado: "previsto",
  contaId: "c1",
  categoriaId: "k1",
  descricao: "Escola",
  valorCentavos: 120_000,
  vencimento: "2026-12-10",
  pagoEm: null,
  jurosDescontoCentavos: 0,
  ...dados,
});

const CONTAS = [
  { id: "c1", nome: "Conta da casa", arquivadaEm: null },
  { id: "c2", nome: "Conta antiga", arquivadaEm: "2026-01-01" },
];

const categoria = (id: string, nome: string, tipo: string, paiId: string | null = null) => ({
  id,
  nome,
  tipo,
  paiId,
  arquivadaEm: null,
});
const CATEGORIAS = [
  categoria("k1", "Educação", "despesa"),
  categoria("k2", "Alimentação", "despesa"),
  categoria("k3", "Padaria", "despesa", "k2"),
  categoria("k4", "Salário", "receita"),
];

interface Opcoes {
  itens?: Item[];
  contas?: typeof CONTAS;
  falhas?: number[];
}

/** API simulada com memória; os contratos dela são testados em apps/api/test. */
async function abrir(page: Page, { itens = [], contas = CONTAS, falhas = [] }: Opcoes = {}) {
  const todos = [...itens];
  const enviados: { chave: string | undefined; corpo: Record<string, unknown> }[] = [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
  // 8 de dezembro em São Paulo.
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));

  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.pathname === "/api/v1/eu") {
      return rota.fulfill({
        json: { usuarioId: "u1", familiaId: "f1", papel: "adulto", flags: [] },
      });
    }
    if (url.pathname === "/api/v1/contas") return rota.fulfill({ json: { contas } });
    if (url.pathname === "/api/v1/categorias") return rota.fulfill({ json: CATEGORIAS });
    if (pedido.method() === "GET") {
      const de = url.searchParams.get("de") ?? "";
      const ate = url.searchParams.get("ate") ?? "";
      const doPeriodo = todos.filter((i) => i.vencimento >= de && i.vencimento <= ate);
      const inicio = Number(url.searchParams.get("cursor") ?? 0);
      const fim = inicio + 50;
      return rota.fulfill({
        json: {
          itens: doPeriodo.slice(inicio, fim),
          proximoCursor: fim < doPeriodo.length ? String(fim) : null,
        },
      });
    }
    const corpo = pedido.postDataJSON() as Record<string, unknown>;
    const chave = pedido.headers()["idempotency-key"];
    enviados.push({ chave, corpo });
    const falha = falhas.shift();
    if (falha !== undefined) return rota.fulfill({ status: falha });
    const novo = item(chave ?? "", {
      ...corpo,
      descricao: corpo.descricao ?? CATEGORIAS.find((k) => k.id === corpo.categoriaId)?.nome,
      estado: corpo.pagoEm === undefined ? "previsto" : "pago",
    });
    todos.push(novo);
    return rota.fulfill({ status: 201, json: novo });
  });

  await page.goto("/lancamentos");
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
const novo = (page: Page) => page.getByRole("button", { name: "Novo lançamento" });
const salvar = (page: Page) => formulario(page).getByRole("button", { name: "Salvar" }).click();
/** Card no celular, linha de tabela nos demais. */
const linha = (page: Page, texto: string) =>
  page.getByRole("main").locator("li, tbody tr").filter({ hasText: texto });

test("FFN-RF-002: criar uma despesa prevista", async ({ page }) => {
  const { enviados, violacoes } = await abrir(page);
  await expect(page.getByText("Nenhum lançamento neste mês.")).toBeVisible();

  await novo(page).click();
  await formulario(page).getByLabel("Valor (R$)").fill("1.200");
  await formulario(page).getByLabel("Descrição (opcional)").fill("Escola");
  await formulario(page).getByLabel("Categoria").selectOption("k1");
  await expect(formulario(page).getByLabel("Conta")).toHaveValue("c1");
  await expect(formulario(page).getByLabel("Conta").locator("option")).toHaveText([
    "Conta da casa",
  ]);
  await formulario(page).getByLabel("Vencimento").fill("2026-12-10");
  await semViolacoesSerias(page);
  await salvar(page);

  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  await expect(formulario(page)).toHaveCount(0);
  await expect(novo(page)).toBeFocused();
  await expect(linha(page, "Escola")).toContainText("-R$ 1.200,00");
  await expect(linha(page, "Escola")).toContainText("previsto");
  expect(enviados).toEqual([
    {
      chave: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/) as unknown,
      corpo: {
        tipo: "despesa",
        contaId: "c1",
        categoriaId: "k1",
        descricao: "Escola",
        valorCentavos: 120_000,
        vencimento: "2026-12-10",
      },
    },
  ]);
  await semViolacoesSerias(page);
  expect(violacoes).toEqual([]);
});

test("FFN-RF-002: receita já recebida, sem descrição, em outro mês", async ({ page }) => {
  const { enviados } = await abrir(page);
  await novo(page).click();
  await formulario(page).getByLabel("Receita").check();
  await expect(formulario(page).getByLabel("Categoria").locator("option")).toHaveText([
    "Escolha…",
    "Salário",
  ]);
  await formulario(page).getByLabel("Valor (R$)").fill("5.000,00");
  await formulario(page).getByLabel("Categoria").selectOption("k4");
  await formulario(page).getByLabel("Vencimento").fill("2027-01-05");
  await formulario(page).getByLabel("Já foi recebido").check();
  await expect(formulario(page).getByLabel("Data do pagamento")).toHaveValue("2026-12-08");
  await salvar(page);

  // A tela vai ao mês do que acabou de ser lançado.
  await expect(page.getByRole("heading", { name: "Janeiro de 2027" })).toBeVisible();
  await expect(linha(page, "Salário")).toContainText("+R$ 5.000,00");
  await expect(linha(page, "Salário")).toContainText("pago");
  expect(enviados[0]?.corpo).toMatchObject({ tipo: "receita", pagoEm: "2026-12-08" });
  expect(enviados[0]?.corpo).not.toHaveProperty("descricao");
});

test("FFN-T03: campos inválidos são apontados e nada é enviado", async ({ page }) => {
  const { enviados } = await abrir(page);
  await novo(page).click();
  await formulario(page).getByLabel("Valor (R$)").fill("0");
  await formulario(page).getByLabel("Vencimento").fill("");
  await salvar(page);

  await expect(formulario(page).getByText("Informe um valor maior que zero.")).toBeVisible();
  await expect(formulario(page).getByText("Escolha uma categoria.")).toBeVisible();
  await expect(formulario(page).getByText("Informe a data de vencimento.")).toBeVisible();
  await expect(formulario(page).getByLabel("Valor (R$)")).toBeFocused();
  expect(enviados).toEqual([]);
});

test("FFN-T03: sem conta ativa, o formulário manda cadastrar uma", async ({ page }) => {
  await abrir(page, { contas: [] });
  await novo(page).click();

  await expect(formulario(page).getByText("Cadastre uma conta antes de lançar.")).toBeVisible();
  await formulario(page).getByRole("link", { name: "Ir para Contas" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contas" })).toBeVisible();
});

test("FFN-T03: falha ao salvar mantém o formulário e repete a mesma chave", async ({ page }) => {
  const { enviados } = await abrir(page, { falhas: [500] });
  await novo(page).click();
  await formulario(page).getByLabel("Valor (R$)").fill("32");
  await formulario(page).getByLabel("Categoria").selectOption("k3");
  await salvar(page);

  await expect(formulario(page).getByText("Não conseguimos salvar.")).toBeVisible();
  await expect(formulario(page).getByLabel("Valor (R$)")).toHaveValue("32");
  await salvar(page);

  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  expect(enviados).toHaveLength(2);
  expect(enviados[0]?.chave).toBe(enviados[1]?.chave);
});

test("FFN-T03: navegar entre meses", async ({ page }) => {
  await abrir(page, {
    itens: [item("a", {}), item("b", { descricao: "Mercado", vencimento: "2026-11-30" })],
  });
  await expect(page.getByRole("heading", { name: "Dezembro de 2026" })).toBeVisible();
  await expect(linha(page, "Escola")).toContainText("10/12");
  await expect(linha(page, "Mercado")).toHaveCount(0);

  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(linha(page, "Mercado")).toBeVisible();
  await expect(linha(page, "Escola")).toHaveCount(0);

  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(linha(page, "Escola")).toBeVisible();
});

test("FFN-T03: páginas de 50 carregam conforme a rolagem", async ({ page }) => {
  const itens = Array.from({ length: 60 }, (_, n) => item(`i${n}`, { descricao: `Item ${n}.` }));
  await abrir(page, { itens });
  await expect(linha(page, "Item 0.")).toBeVisible();

  const mais = page.getByRole("button", { name: "Carregar mais" });
  await expect(async () => {
    await page.mouse.wheel(0, 20_000);
    await expect(linha(page, "Item 59.")).toHaveCount(1, { timeout: 500 });
  }).toPass();
  await expect(mais).toHaveCount(0);
});

test("FFN-12: cards no celular, tabela no tablet e no desktop", async ({ page }, info) => {
  await abrir(page, { itens: [item("a", {})] });
  await expect(linha(page, "Escola")).toBeVisible();

  const colunas = {
    mobile: [],
    tablet: ["Data", "Descrição", "Categoria", "Valor"],
    desktop: ["Data", "Descrição", "Categoria", "Conta", "Estado", "Valor"],
  }[info.project.name as "mobile" | "tablet" | "desktop"];
  await expect(page.getByRole("columnheader")).toHaveText(colunas);
  await expect(linha(page, "Escola")).toContainText("previsto");
  expect(await semRolagemHorizontal(page)).toBe(true);
  await semViolacoesSerias(page);
});

test("FFN-T03: atalho N abre o formulário", async ({ page }) => {
  await abrir(page);
  await expect(novo(page)).toBeEnabled();
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(formulario(page)).toBeVisible({ timeout: 500 });
  }).toPass();
});

test("FFN-T03: sem internet, a lista fica só para leitura", async ({ page, context }) => {
  await abrir(page, { itens: [item("a", {})] });
  await expect(linha(page, "Escola")).toBeVisible();

  await context.setOffline(true);

  await expect(page.getByText("Sem internet. Mostrando os lançamentos salvos.")).toBeVisible();
  await expect(novo(page)).toBeDisabled();
});

test("FFN-T03: erro ao carregar permite tentar de novo", async ({ page }) => {
  let vezes = 0;
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({
        json: { usuarioId: "u1", familiaId: "f1", papel: "adulto", flags: [] },
      });
    }
    if (caminho === "/api/v1/contas") return rota.fulfill({ json: { contas: CONTAS } });
    if (caminho === "/api/v1/categorias") return rota.fulfill({ json: CATEGORIAS });
    return ++vezes === 1
      ? rota.fulfill({ status: 500 })
      : rota.fulfill({ json: { itens: [], proximoCursor: null } });
  });
  await page.goto("/lancamentos");

  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByText("Nenhum lançamento neste mês.")).toBeVisible();
});

test("FFN-12: lista e formulário cabem em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, { itens: [item("a", { descricao: "x".repeat(200) })] });
  await expect(linha(page, "xxx")).toBeVisible();
  expect(await semRolagemHorizontal(page)).toBe(true);

  await novo(page).click();
  expect(await semRolagemHorizontal(page)).toBe(true);
});
