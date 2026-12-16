/** FFN-T06-CA-14 — meta de poupança mensal da família na seção Metas (B-048.4). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ERRO = "Informe um número inteiro de 1 a 100.";

async function abrir(page: Page, inicial: number | null = null, falhasNoGet = 0) {
  const enviados: unknown[] = [];
  let percentual = inicial;
  let falhas = falhasNoGet;
  await page.route("**/api/v1/**", async (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (caminho === "/api/v1/categorias") return rota.fulfill({ json: [] });
    if (caminho === "/api/v1/orcamentos") {
      return rota.fulfill({ json: { mes: "2026-12", itens: [] } });
    }
    if (caminho === "/api/v1/metas") return rota.fulfill({ json: { metas: [] } });
    // Formato real: GET e PUT devolvem { percentual }.
    if (caminho === "/api/v1/meta-poupanca") {
      if (pedido.method() === "PUT") {
        const corpo = pedido.postDataJSON() as { percentual: number | null };
        enviados.push(corpo);
        percentual = corpo.percentual;
      } else if (falhas > 0) {
        falhas -= 1;
        return rota.fulfill({ status: 500 });
      }
      return rota.fulfill({ json: { percentual } });
    }
    return rota.fulfill({ status: 404 });
  });
  await page.goto("/orcamento");
  await expect(page.getByRole("heading", { level: 2, name: "Metas" })).toBeVisible();
  return { enviados };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const campo = (page: Page) => page.getByLabel("Meta de poupança (% da receita)");
const salvar = (page: Page) => page.getByRole("button", { name: "Salvar", exact: true });
const frase = (page: Page, n: number) =>
  page.getByText(`Meta da família: poupar ${n}% da receita do mês`);

test("FFN-T06-CA-14: definir 15% mostra a meta e a anuncia", async ({ page }) => {
  const { enviados } = await abrir(page);
  await expect(page.getByText("Sem meta de poupança.")).toBeVisible();
  await semViolacoesSerias(page);

  await campo(page).fill("15");
  await salvar(page).click();

  await expect(frase(page, 15)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Meta de poupança salva." })).toBeVisible();
  await expect(campo(page)).toHaveValue("15");
  expect(enviados).toEqual([{ percentual: 15 }]);
  for (const controle of [campo(page), salvar(page)]) {
    expect((await controle.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-14: campo vazio com Enter remove a meta", async ({ page }) => {
  const { enviados } = await abrir(page, 15);
  await expect(frase(page, 15)).toBeVisible();

  await campo(page).fill("");
  await campo(page).press("Enter");

  await expect(page.getByText("Meta de poupança removida.")).toBeVisible();
  await expect(page.getByText("Sem meta de poupança.")).toBeVisible();
  await expect(frase(page, 15)).toHaveCount(0);
  expect(enviados).toEqual([{ percentual: null }]);
});

test("FFN-T06-CA-14: 0, 101, negativo e decimal mostram o erro sem enviar", async ({ page }) => {
  const { enviados } = await abrir(page, 15);
  for (const valor of ["0", "101", "-5", "15,5", "abc"]) {
    await campo(page).fill(valor);
    await salvar(page).click();
    await expect(page.getByText(ERRO)).toBeVisible();
    await expect(campo(page)).toHaveAttribute("aria-invalid", "true");
  }
  expect(enviados).toEqual([]);
  await expect(frase(page, 15)).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-14: sair do campo não salva", async ({ page }) => {
  const { enviados } = await abrir(page);
  await campo(page).fill("20");
  await campo(page).blur();
  await campo(page).press("Enter");
  await expect(frase(page, 20)).toBeVisible();
  expect(enviados).toEqual([{ percentual: 20 }]);
});

test("FFN-T06-CA-14: erro ao salvar não troca a meta exibida", async ({ page }) => {
  await abrir(page, 15);
  await page.route("**/api/v1/meta-poupanca", (rota) =>
    rota.request().method() === "PUT" ? rota.fulfill({ status: 500 }) : rota.fallback(),
  );
  await campo(page).fill("30");
  await salvar(page).click();
  await expect(page.getByText("Não conseguimos salvar. Tente de novo.")).toBeVisible();
  await expect(frase(page, 15)).toBeVisible();
});

test("FFN-T06-CA-14: erro ao carregar permite tentar de novo", async ({ page }) => {
  await abrir(page, 15, 1);
  await expect(page.getByText("Não conseguimos carregar a meta de poupança.")).toBeVisible();
  await semViolacoesSerias(page);
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(frase(page, 15)).toBeVisible();
});

test("FFN-T06-CA-14: sem internet, a meta fica só para leitura", async ({ page, context }) => {
  await abrir(page, 15);
  await expect(frase(page, 15)).toBeVisible();
  await context.setOffline(true);
  await expect(campo(page)).toBeDisabled();
  await expect(salvar(page)).toBeDisabled();
  await expect(frase(page, 15)).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-14: a meta de poupança cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, 15);
  await expect(frase(page, 15)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("FFN-T06-CA-14: depois de salvar, voltar à tela sem internet mostra o valor novo", async ({
  page,
  context,
}) => {
  await abrir(page, 15);
  await campo(page).fill("20");
  await campo(page).press("Enter");
  await expect(frase(page, 20)).toBeVisible();
  await expect(campo(page)).toBeFocused();

  await page.getByRole("link", { name: "Lançamentos" }).first().click();
  await expect(campo(page)).toHaveCount(0);
  await context.setOffline(true);
  await page.route("**/api/v1/**", (rota) => rota.abort("internetdisconnected"));
  await page.goBack();

  await expect(frase(page, 20)).toBeVisible();
  await expect(campo(page)).toHaveValue("20");
});

test("FFN-T06-CA-14: durante o envio o campo não aceita edição e nada se perde", async ({
  page,
}) => {
  const { enviados } = await abrir(page);
  let liberar = () => {};
  const espera = new Promise<void>((resolver) => (liberar = resolver));
  await page.route("**/api/v1/meta-poupanca", async (rota) => {
    if (rota.request().method() === "PUT") await espera;
    await rota.fallback();
  });
  await campo(page).fill("15");
  await campo(page).press("Enter");

  await expect(salvar(page)).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.type("9");
  await page.keyboard.press("Enter");
  await expect(campo(page)).toHaveValue("15");
  await expect(campo(page)).toHaveAttribute("readonly");
  await expect(campo(page)).toBeFocused();

  liberar();
  await expect(frase(page, 15)).toBeVisible();
  await expect(campo(page)).toHaveValue("15");
  await expect(campo(page)).toBeEditable();
  await expect(salvar(page)).not.toHaveAttribute("aria-disabled", "true");
  expect(enviados).toEqual([{ percentual: 15 }]);
});
