/** FFN-T06-CA-03 / CA-09 / CA-10 / CA-12 / CA-13 / CA-15 / CA-16 — metas na tela de orçamento (FFN-B-028). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const conta = (id: string, nome: string, tipo: string, extra: object = {}) => ({
  id,
  nome,
  tipo,
  banco: null,
  finalConta: null,
  saldoCentavos: 0,
  arquivadaEm: null,
  ...extra,
});

const CONTAS = [
  conta("cofre", "Cofrinho Viagem", "cofrinho", { saldoCentavos: 200_000 }),
  conta("corrente", "Conta Itaú", "corrente"),
  conta("antiga", "Investimento antigo", "investimento", { arquivadaEm: "2026-01-01T00:00:00Z" }),
];

interface MetaApi {
  id: string;
  nome: string;
  contaReservaId: string;
  contaNome: string;
  contaArquivada: boolean;
  valorAlvoCentavos: number;
  prazo: string | null;
  saldoCentavos: number;
  progressoPercentual: number;
  atingida: boolean;
  visivelFilhos: boolean;
}

const meta = (
  nome: string,
  alvo: number,
  saldo: number,
  extra: Partial<MetaApi> = {},
): MetaApi => ({
  id: nome,
  nome,
  contaReservaId: "cofre",
  contaNome: "Cofrinho Viagem",
  contaArquivada: false,
  valorAlvoCentavos: alvo,
  prazo: null,
  saldoCentavos: saldo,
  progressoPercentual: Math.min(100, Math.floor((saldo * 100) / alvo)),
  atingida: saldo >= alvo,
  visivelFilhos: false,
  ...extra,
});

type Pedido = { chave: string | undefined; corpo: Record<string, unknown> };
type Alteracao = { id: string; corpo: { visivelFilhos: boolean } };

async function abrir(page: Page, metas: MetaApi[], statusDoPatch = 200) {
  const enviados: Pedido[] = [];
  const alteracoes: Alteracao[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.pathname === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (url.pathname === "/api/v1/categorias") return rota.fulfill({ json: [] });
    if (url.pathname === "/api/v1/orcamentos") {
      return rota.fulfill({ json: { mes: "2026-12", itens: [] } });
    }
    // Formato real de GET /api/v1/contas (objeto, não array).
    if (url.pathname === "/api/v1/contas") {
      return rota.fulfill({ json: { contas: CONTAS, valorPoupadoMesCentavos: 0 } });
    }
    if (url.pathname === "/api/v1/metas" && pedido.method() === "GET") {
      return rota.fulfill({ json: { metas } });
    }
    if (url.pathname === "/api/v1/metas" && pedido.method() === "POST") {
      const corpo = pedido.postDataJSON() as Record<string, unknown>;
      enviados.push({ chave: pedido.headers()["idempotency-key"], corpo });
      metas.push(
        meta(String(corpo["nome"]), Number(corpo["valorAlvoCentavos"]), 200_000, {
          prazo: (corpo["prazo"] as string | undefined) ?? null,
          visivelFilhos: corpo["visivelFilhos"] === true,
        }),
      );
      return rota.fulfill({ status: 201, json: metas.at(-1) });
    }
    const alvo = /^\/api\/v1\/metas\/([^/]+)$/.exec(url.pathname);
    if (alvo && pedido.method() === "PATCH") {
      const corpo = pedido.postDataJSON() as { visivelFilhos: boolean };
      alteracoes.push({ id: alvo[1] ?? "", corpo });
      if (statusDoPatch !== 200) return rota.fulfill({ status: statusDoPatch });
      const existente = metas.find((m) => m.id === alvo[1]);
      if (existente) existente.visivelFilhos = corpo.visivelFilhos;
      return rota.fulfill({ json: existente });
    }
    return rota.fulfill({ status: 404 });
  });
  await page.goto("/orcamento");
  await expect(page.getByRole("heading", { level: 2, name: "Metas" })).toBeVisible();
  return { enviados, alteracoes };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const item = (page: Page, nome: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(nome, { exact: true }) });

test("FFN-T06-CA-03: criar a meta ligada ao cofrinho mostra 25%", async ({ page }) => {
  const { enviados } = await abrir(page, []);
  await expect(page.getByText("Crie sua primeira meta")).toBeVisible();
  await semViolacoesSerias(page);

  await page.getByRole("button", { name: "Nova meta" }).first().click();
  await page.getByLabel("Nome").fill("Viagem");
  await page.getByLabel("Conta de reserva").selectOption({ label: "Cofrinho Viagem" });
  await page.getByLabel("Valor alvo (R$)").fill("8.000");
  await page.getByLabel("Prazo (mês, opcional)").fill("2027-12");
  await semViolacoesSerias(page);
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByText("Meta criada.")).toBeVisible();
  // O botão do estado vazio sumiu: o foco não pode cair no body (WCAG 2.4.3).
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName))
    .not.toBe("BODY");
  await expect(item(page, "Viagem")).toContainText("até dez/2027");
  await expect(item(page, "Viagem")).toContainText("25%");
  await expect(item(page, "Viagem").getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "25",
  );
  expect(enviados).toHaveLength(1);
  expect(enviados[0]?.chave).toMatch(/^[0-9A-Z]{26}$/);
  expect(enviados[0]?.corpo).toEqual({
    nome: "Viagem",
    contaReservaId: "cofre",
    valorAlvoCentavos: 800_000,
    prazo: "2027-12",
    visivelFilhos: false,
  });
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-09: meta sem prazo mostra 'sem prazo' e não envia prazo", async ({ page }) => {
  const { enviados } = await abrir(page, []);
  await page.getByRole("button", { name: "Nova meta" }).first().click();
  await page.getByLabel("Nome").fill("Reserva");
  await page.getByLabel("Valor alvo (R$)").fill("5000");
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(item(page, "Reserva")).toContainText("sem prazo");
  expect(enviados[0]?.corpo).not.toHaveProperty("prazo");
});

test("FFN-T06-CA-09: o formulário valida nome, valor e teto sem enviar", async ({ page }) => {
  const { enviados } = await abrir(page, []);
  await page.getByRole("button", { name: "Nova meta" }).first().click();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Informe o nome da meta.")).toBeVisible();
  await expect(page.getByText("Informe um valor maior que zero.")).toBeVisible();

  await page.getByLabel("Nome").fill("Casa");
  await page.getByLabel("Valor alvo (R$)").fill("100.000.000,01");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("O valor máximo é R$ 100.000.000,00.")).toBeVisible();
  expect(enviados).toEqual([]);
});

test("FFN-T06-CA-09: prazo vencido recusado pela API aparece em português", async ({ page }) => {
  await abrir(page, []);
  await page.route("**/api/v1/metas", (rota) =>
    rota.request().method() === "POST" ? rota.fulfill({ status: 422 }) : rota.fallback(),
  );
  await page.getByRole("button", { name: "Nova meta" }).first().click();
  await page.getByLabel("Nome").fill("Antiga");
  await page.getByLabel("Valor alvo (R$)").fill("100");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(/não pode ser anterior ao mês atual/)).toBeVisible();
});

test("FFN-T06-CA-10: saldo acima do alvo mostra 100% e meta atingida", async ({ page }) => {
  await abrir(page, [meta("Casa", 800_000, 900_000)]);
  await expect(item(page, "Casa")).toContainText("meta atingida");
  await expect(item(page, "Casa")).toContainText("100%");
  await expect(item(page, "Casa").getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-12: duas metas na mesma conta usam o saldo inteiro", async ({ page }) => {
  await abrir(page, [
    meta("Viagem", 800_000, 200_000, { prazo: "2027-12" }),
    meta("Notebook", 400_000, 200_000),
  ]);
  await expect(item(page, "Viagem").getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "25",
  );
  await expect(item(page, "Notebook").getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "50",
  );
  await expect(item(page, "Viagem")).toContainText("R$ 8.000,00");
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-03: meta de conta arquivada avisa 'conta arquivada'", async ({ page }) => {
  await abrir(page, [meta("Velha", 100_000, 0, { contaArquivada: true })]);
  await expect(item(page, "Velha")).toContainText("conta arquivada");
});

test("FFN-T06-CA-03: o seletor só lista reservas ativas e a tecla M abre o formulário", async ({
  page,
}) => {
  await abrir(page, []);
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("m");
  await expect(page.getByRole("dialog", { name: "Nova meta" })).toBeVisible();
  await expect
    .poll(() => page.getByLabel("Conta de reserva").locator("option").allTextContents())
    .toEqual(["Cofrinho Viagem"]);
  // Dentro de um campo de texto a tecla não abre nada de novo.
  await page.getByLabel("Nome").fill("mm");
  await expect(page.getByLabel("Nome")).toHaveValue("mm");
});

test("FFN-T06-CA-03: erro ao carregar as metas permite tentar de novo", async ({ page }) => {
  let falhou = true;
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (caminho === "/api/v1/metas") {
      return falhou ? rota.fulfill({ status: 500 }) : rota.fulfill({ json: { metas: [] } });
    }
    if (caminho === "/api/v1/orcamentos") {
      return rota.fulfill({ json: { mes: "2026-12", itens: [] } });
    }
    return rota.fulfill({ json: [] });
  });
  await page.goto("/orcamento");
  await expect(page.getByText("Não conseguimos carregar as metas.")).toBeVisible();
  await semViolacoesSerias(page);
  falhou = false;
  await page.getByRole("button", { name: "Tentar de novo" }).last().click();
  await expect(page.getByText("Crie sua primeira meta")).toBeVisible();
});

test("FFN-T06-CA-03: sem internet, as metas ficam só para leitura", async ({ page, context }) => {
  await abrir(page, [meta("Viagem", 800_000, 200_000)]);
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: "Nova meta" })).toBeDisabled();
  await expect(item(page, "Viagem")).toBeVisible();
});

test("FFN-T06-CA-13: o filho vê que a área é só para adultos", async ({ page }) => {
  await page.route("**/api/v1/**", (rota) =>
    new URL(rota.request().url()).pathname === "/api/v1/eu"
      ? rota.fulfill({ json: { usuarioId: "u2", papel: "filho", flags: [] } })
      : rota.fulfill({ status: 403 }),
  );
  await page.goto("/orcamento");
  await expect(page.getByText("Esta área é só para adultos.")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Nova meta" })).toHaveCount(0);
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-03: as metas cabem em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, [meta("Reserva de emergência com nome bem comprido", 800_000, 200_000)]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("FFN-T06-CA-15: criar com 'Visível aos filhos' marcada mostra a marca na lista", async ({
  page,
}) => {
  const { enviados } = await abrir(page, []);
  await page.getByRole("button", { name: "Nova meta" }).first().click();
  // Desmarcada por padrão.
  await expect(page.getByLabel("Visível aos filhos")).not.toBeChecked();
  await page.getByLabel("Nome").fill("Bicicleta");
  await page.getByLabel("Valor alvo (R$)").fill("1000");
  await page.getByLabel("Visível aos filhos").check();
  await semViolacoesSerias(page);
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByText("Meta criada.")).toBeVisible();
  expect(enviados[0]?.corpo).toMatchObject({ nome: "Bicicleta", visivelFilhos: true });
  await expect(item(page, "Bicicleta")).toContainText("visível aos filhos");
  await expect(item(page, "Bicicleta").getByLabel("Visível aos filhos")).toBeChecked();
});

test("FFN-T06-CA-16: o adulto liga e desliga a visibilidade na lista", async ({ page }) => {
  const { alteracoes } = await abrir(page, [meta("Viagem", 800_000, 200_000)]);
  const caixa = item(page, "Viagem").getByLabel("Visível aos filhos");
  await expect(caixa).not.toBeChecked();
  await expect(item(page, "Viagem")).not.toContainText("visível aos filhos");

  await caixa.click();
  await expect(page.getByText("Meta visível aos filhos.")).toBeVisible();
  await expect(item(page, "Viagem")).toContainText("visível aos filhos");
  await expect(caixa).toBeChecked();
  await semViolacoesSerias(page);

  await caixa.click();
  await expect(page.getByText("Meta oculta dos filhos.")).toBeVisible();
  await expect(item(page, "Viagem")).not.toContainText("visível aos filhos");
  expect(alteracoes).toEqual([
    { id: "Viagem", corpo: { visivelFilhos: true } },
    { id: "Viagem", corpo: { visivelFilhos: false } },
  ]);
});

test("FFN-T06-CA-16: meta que sumiu (404) avisa sem mudar a marca", async ({
  page,
}) => {
  await abrir(page, [meta("Viagem", 800_000, 200_000)], 404);
  await item(page, "Viagem").getByLabel("Visível aos filhos").click();
  await expect(page.getByText("Essa meta não existe mais. Confira a lista.")).toBeVisible();
  await expect(item(page, "Viagem")).not.toContainText("visível aos filhos");
});

test("FFN-T06-CA-16: sem internet a visibilidade não muda", async ({ page, context }) => {
  await abrir(page, [meta("Viagem", 800_000, 200_000)]);
  await context.setOffline(true);
  await expect(item(page, "Viagem").getByLabel("Visível aos filhos")).toBeDisabled();
});
