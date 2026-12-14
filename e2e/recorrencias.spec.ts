/** FFN-RF-006 / FFN-T03-CA-03 — repetir todo mês pela tela (T-003.24). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ALUGUEL = {
  id: "l1",
  tipo: "despesa",
  estado: "previsto",
  contaId: "c1",
  categoriaId: "k1",
  descricao: "Aluguel",
  valorCentavos: 200_000,
  vencimento: "2026-12-05",
  pagoEm: null,
  jurosDescontoCentavos: 0,
  recorrenciaId: "r1",
};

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
      "/api/v1/lancamentos": { itens: [ALUGUEL], proximoCursor: null },
    };
    if (pedido.method() === "GET") return rota.fulfill({ json: respostas[caminho] ?? {} });
    enviados.push({ metodo: pedido.method(), caminho, corpo: pedido.postDataJSON() as unknown });
    return rota.fulfill({ status: 201, json: { id: "r1", lancamentos: [] } });
  });
  await page.goto("/lancamentos");
  return enviados;
}

const janela = (page: Page) => page.getByRole("dialog");

test("FFN-T03-CA-03: criar uma conta que se repete", async ({ page }) => {
  const enviados = await abrir(page);
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await janela(page).getByLabel("Repetir todo mês").check();
  await janela(page).getByLabel("Valor (R$)").fill("2.000");
  await janela(page).getByLabel("Categoria").selectOption("k1");
  await janela(page).getByLabel("Primeiro vencimento").fill("2027-01-05");
  await expect(janela(page).getByLabel("Parcelar em várias vezes")).toHaveCount(0);
  await expect(janela(page).getByLabel("Já foi pago")).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  await janela(page).getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByText("Repetição criada.")).toBeVisible();
  expect(enviados).toEqual([
    {
      metodo: "POST",
      caminho: "/api/v1/recorrencias",
      corpo: {
        contaId: "c1",
        categoriaId: "k1",
        valorCentavos: 200_000,
        diaDoMes: 5,
        inicio: "2027-01-05",
      },
    },
  ]);
});

test("FFN-RF-006: encerrar a repetição por um dos lançamentos", async ({ page }) => {
  const enviados = await abrir(page);
  await page.getByRole("button", { name: "Aluguel" }).click();
  page.on("dialog", (confirmacao) => void confirmacao.accept());
  await janela(page).getByRole("button", { name: "Encerrar repetição" }).click();

  await expect(page.getByText("Repetição encerrada.")).toBeVisible();
  expect(enviados).toEqual([
    { metodo: "PATCH", caminho: "/api/v1/recorrencias/r1", corpo: { ativa: false } },
  ]);
});
