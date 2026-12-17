/** FFN-RF-003 / FFN-T02 — despesa rápida. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const categoria = (id: string, nome: string, tipo = "despesa") => ({
  id,
  nome,
  tipo,
  paiId: null,
  arquivadaEm: null,
});
const CATEGORIAS = [
  categoria("k1", "Educação"),
  categoria("k2", "Mercado"),
  categoria("k3", "Salário", "receita"),
];
const CONTAS = [
  { id: "c1", nome: "Caixa", arquivadaEm: null },
  { id: "c2", nome: "Nubank", arquivadaEm: null },
];

type Operacao = { clientId: string; payload: Record<string, unknown> };

interface Opcoes {
  papel?: string;
  contas?: typeof CONTAS;
  /** Categorias dos lançamentos já feitos, para os atalhos. */
  recentes?: string[];
  /** Respostas do /sync, na ordem: um status de erro ou "rejeitada". */
  falhas?: (number | "rejeitada")[];
}

async function abrir(page: Page, opcoes: Opcoes = {}) {
  const { papel = "adulto", contas = CONTAS, recentes = ["k2"], falhas = [] } = opcoes;
  const lotes: Operacao[][] = [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
  // 8 de dezembro em São Paulo; o relógio só anda quando o teste manda.
  await page.clock.install({ time: new Date("2026-12-08T15:00:00Z") });
  await page.addInitScript(() => localStorage.setItem("ffn.ultimaConta", "c2"));

  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", familiaId: "f1", papel, flags: [] } });
    }
    if (caminho === "/api/v1/contas") return rota.fulfill({ json: { contas } });
    // A tela inicial do filho; os testes dela ficam em resumo-familiar.spec.ts.
    if (caminho === "/api/v1/resumo-familiar") {
      return rota.fulfill({
        json: {
          mes: "2026-12",
          valorPoupadoCentavos: 0,
          percentual: null,
          metaPoupancaPercentual: null,
          metas: [],
          dica: "Guardar antes de gastar é um bom jeito de realizar os planos da família.",
        },
      });
    }
    // O painel tem os próprios testes (painel.spec.ts).
    if (caminho === "/api/v1/painel") {
      const zero = { receitasCentavos: 0, despesasCentavos: 0 };
      return rota.fulfill({
        json: {
          mes: "2026-12",
          atualizadoEm: "2026-12-08T15:00:00Z",
          saldoContasCentavos: 0,
          previsto: zero,
          pago: zero,
          vencimentos: [],
        },
      });
    }
    if (caminho === "/api/v1/categorias") return rota.fulfill({ json: CATEGORIAS });
    if (caminho === "/api/v1/lancamentos") {
      const itens = recentes.map((categoriaId, n) => ({
        id: `l${n}`,
        tipo: "despesa",
        contaId: "c1",
        categoriaId,
      }));
      return rota.fulfill({ json: { itens, proximoCursor: null } });
    }
    const lote = rota.request().postDataJSON() as Operacao[];
    lotes.push(lote);
    const falha = falhas.shift();
    if (typeof falha === "number") return rota.fulfill({ status: falha });
    return rota.fulfill({
      json: lote.map(({ clientId }) => ({ clientId, resultado: falha ?? "aplicada" })),
    });
  });

  await page.goto("/");
  return { lotes, violacoes };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const semRolagemHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const lancar = (page: Page) => page.getByRole("button", { name: "Lançar despesa" });
const folha = (page: Page) => page.getByRole("dialog");
const salvar = (page: Page) => folha(page).getByRole("button", { name: "Salvar" });
const desfazer = (page: Page) => page.getByRole("button", { name: "Desfazer" });

async function preencher(page: Page, valor = "45,90") {
  await lancar(page).click();
  await folha(page).getByLabel("Valor (R$)").fill(valor);
  await folha(page).getByRole("button", { name: "Mercado" }).click();
}

test("FFN-T02-CA-01: valor, categoria recente e Salvar bastam", async ({ page }) => {
  const { lotes, violacoes } = await abrir(page);
  await lancar(page).click();
  // O cursor já está no valor e a última conta usada já está escolhida.
  await expect(folha(page).getByLabel("Valor (R$)")).toBeFocused();
  await expect(folha(page).getByLabel("Conta")).toHaveValue("c2");
  await expect(folha(page).getByLabel("Data")).toHaveValue("2026-12-08");

  await page.keyboard.type("45,90");
  const mercado = folha(page).getByRole("button", { name: "Mercado" });
  await mercado.click(); // toque 1
  await expect(mercado).toHaveAttribute("aria-pressed", "true");
  await semViolacoesSerias(page);
  await salvar(page).click(); // toque 2

  await expect(page.getByText("Despesa de R$ 45,90 salva.")).toBeVisible();
  await expect(folha(page)).toHaveCount(0);
  await expect(lancar(page)).toBeFocused();
  await semViolacoesSerias(page);
  expect(lotes).toEqual([]);

  await page.clock.runFor(5000);
  await expect(desfazer(page)).toHaveCount(0);
  expect(lotes).toEqual([
    [
      {
        clientId: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/) as unknown,
        tipo: "lancamento.criar",
        criadoEm: expect.stringContaining("2026-12-08T15:00") as unknown,
        payload: {
          tipo: "despesa",
          contaId: "c2",
          categoriaId: "k2",
          valorCentavos: 4590,
          vencimento: "2026-12-08",
          pagoEm: "2026-12-08",
        },
      },
    ],
  ]);
  expect(violacoes).toEqual([]);
});

test("FFN-T02: Desfazer em até 5 s não envia nada", async ({ page }) => {
  const { lotes } = await abrir(page);
  await preencher(page);
  await salvar(page).click();
  await page.clock.runFor(4000);
  await desfazer(page).click();

  await expect(page.getByText("Despesa desfeita.")).toBeVisible();
  await page.clock.runFor(10_000);
  expect(lotes).toEqual([]);
});

test("FFN-T02: ir para segundo plano envia sem esperar", async ({ page }) => {
  const { lotes } = await abrir(page);
  await preencher(page);
  await salvar(page).click();

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  await expect.poll(() => lotes.length).toBe(1);
  await page.clock.runFor(10_000);
  expect(lotes).toHaveLength(1);
});

test("FFN-T02: falha no envio guarda a despesa e repete a mesma chave", async ({ page }) => {
  const { lotes } = await abrir(page, { falhas: [500] });
  await preencher(page);
  await salvar(page).click();
  await page.clock.runFor(5000);

  await expect(page.getByText("1 despesa ainda não foi enviada.")).toBeVisible();
  await page.getByRole("button", { name: "Tentar de novo" }).click();

  await expect(page.getByText("ainda não foi enviada")).toHaveCount(0);
  expect(lotes).toHaveLength(2);
  expect(lotes[1]?.[0]?.clientId).toBe(lotes[0]?.[0]?.clientId);
});

test("FFN-ADR-012: recusada precisa de ajuste e reenvia a mesma chave", async ({ page }) => {
  const { lotes } = await abrir(page, { falhas: ["rejeitada"] });
  await preencher(page);
  await salvar(page).click();
  await page.clock.runFor(5000);

  await expect(page.getByText("Precisa de ajuste")).toBeVisible();
  await semViolacoesSerias(page);
  await page.getByRole("button", { name: "Ajustar" }).click();
  await expect(folha(page).getByLabel("Valor (R$)")).toHaveValue("45,90");
  await folha(page).getByLabel("Conta").selectOption("c1");
  await salvar(page).click();
  await page.clock.runFor(5000);

  await expect.poll(() => lotes.length).toBe(2);
  expect(lotes[1]?.[0]?.clientId).toBe(lotes[0]?.[0]?.clientId);
  expect(lotes[1]?.[0]?.payload.contaId).toBe("c1");
  await expect(page.getByText("Precisa de ajuste")).toHaveCount(0);
});

test("FFN-ADR-012: recusada só some se a pessoa descartar", async ({ page }) => {
  await abrir(page, { falhas: ["rejeitada"] });
  await preencher(page);
  await salvar(page).click();
  await page.clock.runFor(5000);

  page.once("dialog", (pergunta) => void pergunta.accept());
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByText("Precisa de ajuste")).toHaveCount(0);
});

test("FFN-T02: campos inválidos são apontados e nada é enviado", async ({ page }) => {
  const { lotes } = await abrir(page);
  await lancar(page).click();
  await salvar(page).click();

  await expect(folha(page).getByText("Informe um valor maior que zero.")).toBeVisible();
  await expect(folha(page).getByText("Escolha uma categoria.")).toBeVisible();
  await page.clock.runFor(6000);
  expect(lotes).toEqual([]);
});

test("FFN-T02: os atalhos são as categorias mais usadas, até 5", async ({ page }) => {
  await abrir(page, { recentes: ["k1", "k2", "k2"] });
  await lancar(page).click();

  await expect(folha(page).getByRole("group", { name: "Recentes" }).getByRole("button")).toHaveText(
    ["Mercado", "Educação"],
  );
  // Sem receitas na lista completa.
  await expect(folha(page).getByLabel("Categoria").locator("option")).toHaveText([
    "Escolha…",
    "Educação",
    "Mercado",
  ]);
});

test("FFN-T02: sair com valor digitado pede confirmação", async ({ page }) => {
  await abrir(page);
  await lancar(page).click();
  await folha(page).getByLabel("Valor (R$)").fill("10");

  page.once("dialog", (pergunta) => void pergunta.dismiss());
  await page.keyboard.press("Escape");
  await expect(folha(page)).toBeVisible();

  page.once("dialog", (pergunta) => void pergunta.accept());
  await page.keyboard.press("Escape");
  await expect(folha(page)).toHaveCount(0);
});

test("FFN-T02: sem conta, manda cadastrar uma", async ({ page }) => {
  await abrir(page, { contas: [] });
  await lancar(page).click();

  await expect(folha(page).getByText("Cadastre uma conta antes de lançar.")).toBeVisible();
});

test("FFN-T02: atalho N abre no Painel", async ({ page }) => {
  await abrir(page);
  await expect(lancar(page)).toBeVisible();
  // O botão aparece um instante antes de o atalho passar a ser ouvido.
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(folha(page)).toBeVisible({ timeout: 500 });
  }).toPass();

  await expect(folha(page).getByLabel("Valor (R$)")).toBeFocused();
});

test("FFN-T02-CA-03: filho não tem o lançamento rápido", async ({ page }) => {
  await abrir(page, { papel: "filho" });
  await expect(page.getByRole("heading", { level: 1, name: "Resumo" })).toBeVisible();

  await expect(lancar(page)).toHaveCount(0);
  await page.keyboard.press("n");
  await expect(folha(page)).toHaveCount(0);
});

test("FFN-12: formulário e aviso cabem em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  await preencher(page, "1.234.567,89");
  expect(await semRolagemHorizontal(page)).toBe(true);
  await salvar(page).click();
  await expect(desfazer(page)).toBeVisible();
  expect(await semRolagemHorizontal(page)).toBe(true);
});
