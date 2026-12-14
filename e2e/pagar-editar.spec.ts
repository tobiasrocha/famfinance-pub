/** FFN-RF-004 / FFN-T03 — pagar, corrigir e cancelar pela lista (T-003.13). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Item = Record<string, unknown> & { id: string };

const item = (dados: Record<string, unknown> = {}): Item => ({
  id: "a",
  tipo: "despesa",
  estado: "previsto",
  contaId: "c1",
  categoriaId: "k1",
  descricao: "Escola",
  valorCentavos: 120_000,
  jurosDescontoCentavos: 0,
  vencimento: "2026-12-10",
  pagoEm: null,
  ...dados,
});

const CONTAS = [
  { id: "c1", nome: "Conta da casa", arquivadaEm: null },
  { id: "c2", nome: "Carteira", arquivadaEm: null },
];
const CATEGORIAS = [
  { id: "k1", nome: "Educação", tipo: "despesa", paiId: null, arquivadaEm: null },
  { id: "k2", nome: "Moradia", tipo: "despesa", paiId: null, arquivadaEm: null },
];

/** API simulada com memória; as regras do ciclo são testadas em apps/api/test. */
async function abrir(page: Page, itens: Item[] = [item()], falhas: number[] = []) {
  const todos = itens.map((i) => ({ ...i }));
  const pedidos: string[] = [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
  // 8 de dezembro em São Paulo.
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));

  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({
        json: { usuarioId: "u1", familiaId: "f1", papel: "adulto", flags: [] },
      });
    }
    if (caminho === "/api/v1/contas") return rota.fulfill({ json: { contas: CONTAS } });
    if (caminho === "/api/v1/categorias") return rota.fulfill({ json: CATEGORIAS });
    if (pedido.method() === "GET") {
      return rota.fulfill({ json: { itens: todos, proximoCursor: null } });
    }
    const corpo = (pedido.postDataJSON() ?? {}) as Record<string, unknown>;
    pedidos.push(
      `${pedido.method()} ${caminho.replace("/api/v1/lancamentos/", "")} ${JSON.stringify(corpo)}`,
    );
    const falha = falhas.shift();
    if (falha !== undefined) return rota.fulfill({ status: falha });
    const alvo = todos.find((i) => caminho.includes(`/lancamentos/${i.id}`));
    if (!alvo) return rota.fulfill({ status: 404 });
    if (!caminho.endsWith("/pagamento")) Object.assign(alvo, corpo);
    else if (pedido.method() === "DELETE") {
      Object.assign(alvo, { estado: "previsto", pagoEm: null, jurosDescontoCentavos: 0 });
    } else {
      const pago = (corpo.valorPagoCentavos ?? alvo.valorCentavos) as number;
      Object.assign(alvo, {
        estado: "pago",
        pagoEm: corpo.pagoEm,
        contaId: corpo.contaId,
        jurosDescontoCentavos: pago - (alvo.valorCentavos as number),
      });
    }
    return rota.fulfill({ json: alvo });
  });

  await page.goto("/lancamentos");
  return { pedidos, violacoes };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const dialogo = (page: Page) => page.getByRole("dialog");
const linha = (page: Page, texto = "Escola") =>
  page.getByRole("main").locator("li, tbody tr").filter({ hasText: texto });
const botao = (page: Page, nome: string) => page.getByRole("button", { name: nome, exact: true });
const abrirItem = (page: Page) => linha(page).getByRole("button", { name: "Escola" }).click();

test("FFN-T03-CA-01: do previsto ao pago, e desfazer", async ({ page }) => {
  const { pedidos, violacoes } = await abrir(page);
  await linha(page).getByRole("button", { name: "Marcar como pago" }).click();
  await expect(dialogo(page).getByLabel("Data do pagamento")).toHaveValue("2026-12-08");
  await expect(dialogo(page).getByLabel("Valor pago (R$)")).toHaveValue("1.200,00");
  await semViolacoesSerias(page);
  await dialogo(page).getByRole("button", { name: "Confirmar" }).click();

  await expect(page.getByText("Pago em 08/12.")).toBeVisible();
  await expect(linha(page)).toContainText("pago");
  await expect(linha(page).getByRole("button", { name: "Marcar como pago" })).toHaveCount(0);
  await semViolacoesSerias(page);

  await botao(page, "Desfazer").click();
  await expect(linha(page)).toContainText("previsto");
  await expect.poll(() => pedidos).toEqual([
    'POST a/pagamento {"pagoEm":"2026-12-08","valorPagoCentavos":120000,"contaId":"c1"}',
    "DELETE a/pagamento {}",
  ]);
  expect(violacoes).toEqual([]);
});

test("FFN-RF-004: juros e outra conta; desfazer devolve a conta", async ({ page }) => {
  const { pedidos } = await abrir(page);
  await linha(page).getByRole("button", { name: "Marcar como pago" }).click();
  await dialogo(page).getByLabel("Valor pago (R$)").fill("1.210,50");
  await dialogo(page).getByLabel("Conta").selectOption("c2");
  await dialogo(page).getByRole("button", { name: "Confirmar" }).click();
  await expect(linha(page)).toContainText("-R$ 1.210,50");

  await botao(page, "Desfazer").click();
  await expect(linha(page)).toContainText("-R$ 1.200,00");
  await expect.poll(() => pedidos.slice(1)).toEqual(["DELETE a/pagamento {}", 'PATCH a {"contaId":"c1"}']);
});

test("FFN-T03: tecla P paga o item focado", async ({ page }) => {
  await abrir(page);
  await linha(page).getByRole("button", { name: "Escola" }).focus();
  await page.keyboard.press("p");
  await expect(dialogo(page).getByRole("button", { name: "Confirmar" })).toBeVisible();
});

test("FFN-RF-004: corrigir envia só o que mudou", async ({ page }) => {
  const { pedidos } = await abrir(page);
  await linha(page).getByRole("button", { name: "Escola" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialogo(page).getByLabel("Valor (R$)")).toHaveValue("1.200,00");
  await dialogo(page).getByLabel("Valor (R$)").fill("1.250");
  await dialogo(page).getByLabel("Categoria").selectOption("k2");
  await semViolacoesSerias(page);
  await dialogo(page).getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  await expect(linha(page)).toContainText("-R$ 1.250,00");
  await expect
    .poll(() => pedidos)
    .toEqual(['PATCH a {"categoriaId":"k2","valorCentavos":125000}']);
});

test("FFN-RF-004: cancelar, desfazer e reativar", async ({ page }) => {
  const { pedidos } = await abrir(page);
  await abrirItem(page);
  await dialogo(page).getByRole("button", { name: "Cancelar lançamento" }).click();
  await expect(page.getByText("Lançamento cancelado.")).toBeVisible();
  await expect(linha(page)).toContainText("cancelado");

  await botao(page, "Desfazer").click();
  await expect(linha(page)).toContainText("previsto");

  await abrirItem(page);
  await dialogo(page).getByRole("button", { name: "Cancelar lançamento" }).click();
  await abrirItem(page);
  await semViolacoesSerias(page);
  await dialogo(page).getByRole("button", { name: "Reativar" }).click();
  await expect(linha(page)).toContainText("previsto");
  await expect.poll(() => pedidos.at(-1)).toBe('PATCH a {"estado":"previsto"}');
});

test("FFN-RF-004: pago pode ter o pagamento desfeito pelo detalhe", async ({ page }) => {
  const { pedidos } = await abrir(page, [item({ estado: "pago", pagoEm: "2026-12-01" })]);
  await abrirItem(page);
  await dialogo(page).getByRole("button", { name: "Desfazer pagamento" }).click();
  await expect(linha(page)).toContainText("previsto");
  await expect.poll(() => pedidos).toEqual(["DELETE a/pagamento {}"]);
});

test("FFN-T03: conciliado só pode ser consultado", async ({ page }) => {
  await abrir(page, [item({ estado: "conciliado", pagoEm: "2026-12-01" })]);
  await abrirItem(page);
  await expect(dialogo(page).getByText("não pode mais ser alterado")).toBeVisible();
  await expect(dialogo(page).getByRole("button")).toHaveText(["Fechar"]);
});

test("FFN-T03: deslizar para a esquerda revela Cancelar", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "só no celular");
  await abrir(page);
  await expect(linha(page).getByRole("button", { name: "Cancelar" })).toHaveCount(0);
  const caixa = (await linha(page).getByText("Educação").boundingBox())!;
  const y = caixa.y + caixa.height / 2;
  await page.mouse.move(caixa.x + 150, y);
  await page.mouse.down();
  await page.mouse.move(caixa.x + 20, y, { steps: 5 });
  await page.mouse.up();

  await linha(page).getByRole("button", { name: "Cancelar" }).click();
  await expect(linha(page)).toContainText("cancelado");
});

test("FFN-T03: falha ao pagar mantém o diálogo", async ({ page }) => {
  await abrir(page, [item()], [500]);
  await linha(page).getByRole("button", { name: "Marcar como pago" }).click();
  await dialogo(page).getByRole("button", { name: "Confirmar" }).click();
  await expect(dialogo(page).getByText("Não conseguimos salvar.")).toBeVisible();
});

test("FFN-T03: mudança feita em outro lugar é avisada", async ({ page }) => {
  await abrir(page, [item()], [409]);
  await abrirItem(page);
  await dialogo(page).getByRole("button", { name: "Cancelar lançamento" }).click();
  await expect(page.getByText("Este lançamento mudou em outro lugar.")).toBeVisible();
});

test("FFN-T03: sem internet não há como alterar", async ({ page, context }) => {
  await abrir(page);
  await expect(linha(page)).toBeVisible();
  await context.setOffline(true);
  await expect(linha(page).getByRole("button", { name: "Marcar como pago" })).toBeDisabled();
});
