/** FFN-RF-027 / FFN-T03-CA-05 — buscar e filtrar pela tela (T-003.25). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function abrir(page: Page) {
  const consultas: string[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", (rota) => {
    const url = new URL(rota.request().url());
    const respostas: Record<string, unknown> = {
      "/api/v1/eu": { usuarioId: "u1", papel: "adulto", flags: [] },
      "/api/v1/contas": { contas: [{ id: "c1", nome: "Conta", arquivadaEm: null }] },
      "/api/v1/categorias": [
        { id: "k1", nome: "Alimentação", tipo: "despesa", paiId: null, arquivadaEm: null },
      ],
    };
    if (url.pathname === "/api/v1/lancamentos") {
      consultas.push(url.search);
      return rota.fulfill({ json: { itens: [], proximoCursor: null } });
    }
    return rota.fulfill({ json: respostas[url.pathname] ?? {} });
  });
  await page.goto("/lancamentos");
  await expect(page.getByText("Nenhum lançamento neste mês.")).toBeVisible();
  return consultas;
}

const busca = (page: Page) => page.getByRole("searchbox", { name: "Buscar por descrição" });

test("FFN-T03-CA-05: buscar com categoria e limpar", async ({ page }) => {
  const consultas = await abrir(page);

  await page.keyboard.press("/");
  await expect(busca(page)).toBeFocused();
  await busca(page).fill("padaria");
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page.getByLabel("Categoria").selectOption("k1");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  // No celular os filtros são uma folha sobre a lista.
  const fechar = page.getByRole("button", { name: "Fechar" });
  if (await fechar.isVisible()) await fechar.click();

  await expect(page.getByText("Nenhum lançamento com esses filtros.")).toBeVisible();
  await expect(page.getByText("Busca: padaria · Categoria: Alimentação")).toBeVisible();
  await expect
    .poll(() => consultas.at(-1))
    .toBe("?de=2026-12-01&ate=2026-12-31&q=padaria&categoriaId=k1");

  await page.getByRole("main").getByRole("button", { name: "Limpar filtros" }).last().click();

  await expect(page.getByText("Nenhum lançamento neste mês.")).toBeVisible();
  await expect(busca(page)).toHaveValue("");
});
