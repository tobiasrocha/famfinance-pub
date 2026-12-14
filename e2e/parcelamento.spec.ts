/** FFN-RF-005 / FFN-T03-CA-02 — parcelar pela tela (T-003.23). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function abrir(page: Page) {
  const enviados: { metodo: string; caminho: string; corpo: unknown }[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    const respostas: Record<string, unknown> = {
      "/api/v1/eu": { usuarioId: "u1", papel: "adulto", flags: [] },
      "/api/v1/contas": { contas: [{ id: "c1", nome: "Conta", arquivadaEm: null }] },
      "/api/v1/categorias": [
        { id: "k1", nome: "Casa", tipo: "despesa", paiId: null, arquivadaEm: null },
      ],
    };
    if (pedido.method() === "GET") {
      return rota.fulfill({ json: respostas[caminho] ?? { itens: [], proximoCursor: null } });
    }
    enviados.push({ metodo: pedido.method(), caminho, corpo: pedido.postDataJSON() as unknown });
    if (caminho !== "/api/v1/parcelamentos") return rota.fulfill({ json: {} });
    return rota.fulfill({
      status: 201,
      json: { id: "p", lancamentos: [{ id: "l1" }, { id: "l2" }, { id: "l3" }] },
    });
  });
  await page.goto("/lancamentos");
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  return enviados;
}

const janela = (page: Page) => page.getByRole("dialog");
const salvar = (page: Page) => janela(page).getByRole("button", { name: "Salvar" }).click();

async function preencher(page: Page, parcelas: string) {
  await janela(page).getByLabel("Parcelar em várias vezes").check();
  await janela(page).getByLabel("Valor total (R$)").fill("1.000");
  await janela(page).getByLabel("Categoria").selectOption("k1");
  await janela(page).getByLabel("Primeiro vencimento").fill("2026-04-10");
  await janela(page).getByLabel("Número de parcelas").fill(parcelas);
}

test("FFN-T03-CA-02: parcelar e desfazer", async ({ page }) => {
  const enviados = await abrir(page);
  await preencher(page, "3");
  // Parcelas nascem previstas.
  await expect(janela(page).getByLabel("Já foi pago")).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  await salvar(page);

  await expect(page.getByText("3 parcelas criadas.")).toBeVisible();
  expect(enviados[0]).toEqual({
    metodo: "POST",
    caminho: "/api/v1/parcelamentos",
    corpo: {
      tipo: "despesa",
      contaId: "c1",
      categoriaId: "k1",
      totalCentavos: 100_000,
      parcelas: 3,
      primeiroVencimento: "2026-04-10",
    },
  });

  await page.getByRole("button", { name: "Desfazer" }).click();

  await expect(page.getByText("Parcelamento desfeito.")).toBeVisible();
  expect(enviados.slice(1)).toEqual(
    ["l1", "l2", "l3"].map((id) => ({
      metodo: "PATCH",
      caminho: `/api/v1/lancamentos/${id}`,
      corpo: { estado: "cancelado" },
    })),
  );
});

test("FFN-RF-005: menos de 2 parcelas é apontado", async ({ page }) => {
  const enviados = await abrir(page);
  await preencher(page, "1");
  await salvar(page);

  await expect(janela(page).getByText("Informe de 2 a 120 parcelas.")).toBeVisible();
  expect(enviados).toEqual([]);
});
