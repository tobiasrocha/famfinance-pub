/** FFN-T10-CA-10 — administrador recusado vê "Entre com Google" (T-004.6). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** A API é simulada na página, como nos demais E2E: aqui só o contrato do 403 importa. */
async function recusado(page: Page) {
  await page.route("**/api/v1/**", (rota) =>
    rota.fulfill({
      status: 403,
      contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", status: 403, codigo: "entrar_com_google" }),
    }),
  );
  await page.goto("/");
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => v.id)).toEqual([]);
}

test("FFN-T10-CA-10: orienta a sair e entrar por Google, sem e-mail nem finanças", async ({
  page,
}) => {
  await recusado(page);

  await expect(page.getByRole("heading", { level: 1, name: "Entre com Google" })).toBeVisible();
  await expect(
    page.getByText(
      "Administradores entram pelo Google, com verificação em duas etapas. Saia e entre de novo escolhendo Google.",
    ),
  ).toBeVisible();
  const sair = page.getByRole("link", { name: "Sair e entrar com Google" });
  await expect(sair).toHaveAttribute("href", "/cdn-cgi/access/logout");
  const caixa = await sair.boundingBox();
  expect(caixa?.height).toBeGreaterThanOrEqual(44);
  expect(caixa?.width).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole("navigation")).toHaveCount(0);

  await page.keyboard.press("Tab");
  await expect(sair).toBeFocused();
  const contorno = await sair.evaluate((el) => parseFloat(getComputedStyle(el).outlineWidth));
  expect(contorno).toBeGreaterThanOrEqual(2);
  await semViolacoesSerias(page);
});

test("FFN-T10-CA-10: tema escuro sem violações sérias", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await recusado(page);
  await expect(page.getByRole("link", { name: "Sair e entrar com Google" })).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T10-CA-10: sem internet avisa e não oferece o link", async ({ page }) => {
  await recusado(page);
  await expect(page.getByRole("link", { name: "Sair e entrar com Google" })).toBeVisible();

  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    window.dispatchEvent(new Event("offline"));
  });

  await expect(page.getByRole("alert")).toContainText("Sem internet");
  await expect(page.getByRole("link", { name: "Sair e entrar com Google" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sair e entrar com Google" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await semViolacoesSerias(page);
});
