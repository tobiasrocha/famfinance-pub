/** FFN-RF-007 / FFN-T07-CA-02 — transferir entre contas (T-003.22). */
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
const COFRINHO = conta("cofrinho", "Cofrinho", "cofrinho", 200_000);

type Corpo = { contaOrigemId: string; contaDestinoId: string; valorCentavos: number };

/** API simulada com memória; as regras são testadas em apps/api/test. */
async function abrir(page: Page, iniciais = [NUBANK, COFRINHO], falhas: number[] = []) {
  const contas = iniciais.map((c) => ({ ...c }));
  let poupado = 0;
  let ultima: Corpo | undefined;
  const enviados: { metodo: string; caminho: string; chave?: string; corpo: unknown }[] = [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));

  const mover = ({ contaOrigemId, contaDestinoId, valorCentavos }: Corpo, sinal: 1 | -1) => {
    for (const c of contas) {
      if (c.id === contaOrigemId) c.saldoCentavos -= sinal * valorCentavos;
      if (c.id === contaDestinoId) c.saldoCentavos += sinal * valorCentavos;
    }
    poupado += sinal * valorCentavos;
  };

  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (pedido.method() === "GET") {
      return rota.fulfill({ json: { contas, valorPoupadoMesCentavos: poupado } });
    }
    const chave = pedido.headers()["idempotency-key"];
    const corpo = pedido.postDataJSON() as Corpo | null;
    enviados.push({ metodo: pedido.method(), caminho, ...(chave && { chave }), corpo });
    const falha = falhas.shift();
    if (falha !== undefined) return rota.fulfill({ status: falha });
    if (corpo) {
      ultima = corpo;
      mover(corpo, 1);
      return rota.fulfill({ status: 201, json: { id: chave, ...corpo } });
    }
    if (ultima) mover(ultima, -1);
    return rota.fulfill({ json: {} });
  });

  await page.goto("/contas");
  await expect(page.getByText("Total das contas")).toBeVisible();
  return { enviados, violacoes };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const transferir = (page: Page) => page.getByRole("button", { name: "Transferir" });
const janela = (page: Page) => page.getByRole("dialog");
const linha = (page: Page, nome: string) => page.getByRole("listitem").filter({ hasText: nome });
const poupado = (page: Page) => page.getByText("Valor poupado no mês");

async function preencher(page: Page, valor = "500") {
  await transferir(page).click();
  await janela(page).getByLabel("Para a conta").selectOption("cofrinho");
  await janela(page).getByLabel("Valor (R$)").fill(valor);
}

const salvar = (page: Page) => janela(page).getByRole("button", { name: "Salvar" }).click();

test("FFN-T07-CA-02: aporte muda os saldos e o valor poupado", async ({ page }) => {
  const { enviados, violacoes } = await abrir(page);
  await expect(poupado(page)).toContainText("R$ 0,00");

  await preencher(page);
  await expect(janela(page).getByLabel("Da conta")).toHaveValue("nubank");
  await semViolacoesSerias(page);
  await salvar(page);

  await expect(page.getByText("Transferência de R$ 500,00 registrada.")).toBeVisible();
  await expect(linha(page, "Nubank")).toContainText("R$ 2.920,00");
  await expect(linha(page, "Cofrinho")).toContainText("R$ 2.500,00");
  await expect(poupado(page)).toContainText("R$ 500,00");
  expect(enviados).toEqual([
    {
      metodo: "POST",
      caminho: "/api/v1/transferencias",
      chave: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/) as unknown,
      corpo: {
        contaOrigemId: "nubank",
        contaDestinoId: "cofrinho",
        valorCentavos: 50_000,
        data: "2026-12-08",
      },
    },
  ]);
  await semViolacoesSerias(page);
  expect(violacoes).toEqual([]);
});

test("FFN-T07: Desfazer cancela a transferência", async ({ page }) => {
  const { enviados } = await abrir(page);
  await preencher(page);
  await salvar(page);
  await page.getByRole("button", { name: "Desfazer" }).click();

  await expect(page.getByText("Transferência desfeita.")).toBeVisible();
  await expect(linha(page, "Nubank")).toContainText("R$ 3.420,00");
  expect(enviados[1]).toMatchObject({
    metodo: "DELETE",
    caminho: `/api/v1/transferencias/${enviados[0]?.chave}`,
  });
});

test("FFN-T07: a tecla T abre; com uma conta só não há o que transferir", async ({ page }) => {
  await abrir(page);
  // O botão aparece um instante antes de o atalho passar a ser ouvido.
  await expect(async () => {
    await page.keyboard.press("t");
    await expect(janela(page)).toBeVisible({ timeout: 500 });
  }).toPass();

  await page.unrouteAll();
  await abrir(page, [NUBANK]);
  await expect(transferir(page)).toBeDisabled();
  await page.keyboard.press("t");
  await expect(janela(page)).toHaveCount(0);
});

test("FFN-T07: contas iguais e valor vazio são apontados", async ({ page }) => {
  const { enviados } = await abrir(page);
  await transferir(page).click();
  await janela(page).getByLabel("Para a conta").selectOption("nubank");
  await salvar(page);

  await expect(janela(page).getByText("Escolha contas diferentes.")).toBeVisible();
  await expect(janela(page).getByText("Informe um valor maior que zero.")).toBeVisible();
  expect(enviados).toEqual([]);
});

test("FFN-T07: falha mantém o formulário e repete a mesma chave", async ({ page }) => {
  const { enviados } = await abrir(page, undefined, [500]);
  await preencher(page);
  await salvar(page);

  await expect(janela(page).getByText("Não conseguimos salvar.")).toBeVisible();
  await salvar(page);

  await expect(janela(page)).toHaveCount(0);
  expect(enviados).toHaveLength(2);
  expect(enviados[1]?.chave).toBe(enviados[0]?.chave);
});

test("FFN-12: transferência cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  await preencher(page, "1.234.567,89");

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
