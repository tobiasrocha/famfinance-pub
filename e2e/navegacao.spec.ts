/** FFN-12 / FFN-T09-CA-02 — menu e telas por papel. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function entrar(page: Page, papel: string, caminho = "/", flags = ["help_center_enabled"]) {
  await page.route("**/api/v1/**", (rota) =>
    new URL(rota.request().url()).pathname === "/api/v1/eu"
      ? rota.fulfill({ json: { usuarioId: "u1", familiaId: "f1", papel, flags } })
      : rota.fulfill({ status: 404 }),
  );
  await page.goto(caminho);
}

const menu = (page: Page) => page.getByRole("navigation", { name: "Principal" });
const titulo = (page: Page, nome: string) => page.getByRole("heading", { level: 1, name: nome });

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => v.id)).toEqual([]);
}

for (const papel of ["administrador", "adulto"]) {
  test(`FFN-12: menu de ${papel} chega a Lançamentos e Contas`, async ({ page }, info) => {
    await entrar(page, papel);
    await expect(titulo(page, "Painel")).toBeVisible();

    const celular = info.project.name === "mobile";
    await expect(menu(page).getByRole("link")).toHaveText(
      celular
        ? ["Painel", "Lançamentos", "Mais"]
        : ["Painel", "Lançamentos", "Contas", "Orçamento", "Relatórios", "Configurações", "Ajuda"],
    );

    await menu(page).getByRole("link", { name: "Lançamentos" }).click();
    await expect(titulo(page, "Lançamentos")).toBeVisible();
    await expect(menu(page).getByRole("link", { name: "Lançamentos" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    if (celular) {
      await menu(page).getByRole("link", { name: "Mais" }).click();
      await page.getByRole("main").getByRole("link", { name: "Contas" }).click();
      // Contas fica dentro de "Mais" no celular.
      await expect(menu(page).getByRole("link", { name: "Mais" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    } else {
      await menu(page).getByRole("link", { name: "Contas" }).click();
    }
    await expect(titulo(page, "Contas")).toBeVisible();
    await semViolacoesSerias(page);
  });
}

test("FFN-T09-CA-02: filho vê só Início, Configurações e Ajuda e não abre telas de finanças", async ({
  page,
}) => {
  await entrar(page, "filho");
  await expect(titulo(page, "Início")).toBeVisible();
  await expect(menu(page).getByRole("link")).toHaveText(["Início", "Configurações", "Ajuda"]);

  for (const caminho of ["/lancamentos", "/contas"]) {
    await page.goto(caminho);
    await expect(page.getByText("Esta área é só para adultos.")).toBeVisible();
  }
  await semViolacoesSerias(page);
});

test("FFN-22-CA-03: com a ajuda desligada, o menu não a mostra em lugar nenhum", async ({
  page,
}) => {
  await entrar(page, "adulto", "/mais", []);

  await expect(titulo(page, "Mais")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ajuda", exact: true })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link", { name: "Contas" })).toBeVisible();
});

test("FFN-12: endereço desconhecido avisa e leva de volta", async ({ page }) => {
  await entrar(page, "adulto", "/nada");

  await expect(titulo(page, "Página não encontrada")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Voltar ao início" }).click();
  await expect(titulo(page, "Painel")).toBeVisible();
});
