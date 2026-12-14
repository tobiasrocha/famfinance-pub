/** FFN-RF-025 / FFN-T10-CA-07 — categorias em Configurações (T-003.28). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const categoria = (id: string, nome: string, paiId: string | null = null) => ({
  id,
  nome,
  tipo: "despesa",
  paiId,
  arquivadaEm: null,
});

async function abrir(page: Page) {
  const enviados: { metodo: string; caminho: string; corpo: unknown }[] = [];
  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    const respostas: Record<string, unknown> = {
      "/api/v1/eu": { usuarioId: "u1", papel: "administrador", flags: [] },
      "/api/v1/membros": [],
      "/api/v1/acesso/solicitacoes": [],
      "/api/v1/categorias": [categoria("k1", "Moradia"), categoria("k2", "Energia", "k1")],
    };
    if (pedido.method() === "GET") return rota.fulfill({ json: respostas[caminho] ?? {} });
    enviados.push({ metodo: pedido.method(), caminho, corpo: pedido.postDataJSON() as unknown });
    return rota.fulfill({ status: 201, json: {} });
  });
  await page.goto("/configuracoes");
  await page.getByRole("button", { name: "Categorias", exact: true }).click();
  return enviados;
}

test("FFN-T10-CA-07: criar Pets dentro de Moradia e arquivar", async ({ page }) => {
  const enviados = await abrir(page);
  await page.getByRole("button", { name: "Nova subcategoria de Moradia" }).click();
  await page.getByRole("dialog").getByLabel("Nome").fill("Pets");
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Categoria salva.")).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  page.on("dialog", (confirmacao) => void confirmacao.accept());
  await page.getByRole("button", { name: "Arquivar Moradia" }).click();
  await expect(page.getByText("Categoria arquivada.")).toBeVisible();

  expect(enviados).toEqual([
    {
      metodo: "POST",
      caminho: "/api/v1/categorias",
      corpo: { nome: "Pets", tipo: "despesa", paiId: "k1" },
    },
    { metodo: "PATCH", caminho: "/api/v1/categorias/k1", corpo: { arquivada: true } },
  ]);
});
