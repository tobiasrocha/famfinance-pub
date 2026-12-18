/** FFN-12-CA-01 — erro de exibição não deixa a tela vazia (FFN-B-060). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * `itens` nulo faz o orçamento falhar ao ser montado. A resposta do orçamento só sai quando o
 * teste chama `liberar`: até lá, a tela já mostra os alertas das metas (404 simulado), que não
 * podem confundir a busca pelo alerta da falha.
 */
async function abrir(page: Page, { segurar = false } = {}) {
  let liberar = () => {};
  const portao = segurar ? new Promise<void>((resolver) => (liberar = resolver)) : undefined;
  await page.route("**/api/v1/**", async (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (caminho === "/api/v1/orcamentos") {
      await portao;
      return rota.fulfill({ json: { mes: "2026-12", itens: null } });
    }
    if (caminho === "/api/v1/categorias") return rota.fulfill({ json: [] });
    return rota.fulfill({ status: 404 });
  });
  await page.goto("/orcamento");
  return liberar;
}

test("FFN-12-CA-01: a falha da tela é anunciada e o menu continua funcionando", async ({
  page,
}) => {
  const liberar = await abrir(page, { segurar: true });
  await expect(page.getByRole("alert")).toHaveCount(2);
  liberar();

  const alerta = page.getByRole("alert").filter({ hasText: "Algo deu errado nesta tela." });
  await expect(alerta).toContainText("Algo deu errado nesta tela.");
  await expect(alerta.getByRole("button", { name: "Recarregar" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Lançamentos" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Lançamentos" })).toBeVisible();
  await expect(page.getByText("Algo deu errado nesta tela.")).toHaveCount(0);
});

test("FFN-12-CA-01: Recarregar carrega a página de novo", async ({ page }) => {
  await abrir(page);
  const recarregada = page.waitForEvent("load");
  await page.getByRole("button", { name: "Recarregar" }).click();
  await recarregada;
  await expect(page.getByText("Algo deu errado nesta tela.")).toBeVisible();
});
