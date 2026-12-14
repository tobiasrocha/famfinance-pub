/**
 * FFN-RF-031 / FFN-22-CA-02 e CA-03 — tela da Central de Ajuda (T-001.12), nos três
 * viewports. A API é simulada; os contratos dela são testados em apps/api/test.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const resumo = (slug: string, titulo: string, papeis: string[]) => ({
  slug,
  titulo,
  papeis,
  telas: [],
});

const INDICE = [
  resumo("adulto/guia", "Guia do adulto", ["administrador", "adulto"]),
  resumo("comum/primeiros-passos", "Primeiros passos", ["todos"]),
];

const CONTEUDO: Record<string, string> = {
  "adulto/guia":
    "# Guia do adulto\n\n## Tarefas\nVeja [Primeiros passos](../comum/primeiros-passos.md).\n\n[CAPTURA: tela]\n\n<script>window.injetado = true</script>",
  "comum/primeiros-passos": "# Primeiros passos\n\n## Como entrar\nEntre com o Google.",
};

async function simularApi(page: Page, opcoes: { flags?: string[] } = {}) {
  const enviados: unknown[] = [];
  await page.route("**/api/v1/**", async (rota) => {
    const url = new URL(rota.request().url());
    const caminho = url.pathname.replace("/api/v1/", "");
    if (caminho === "eu") {
      return rota.fulfill({
        json: {
          usuarioId: "u1",
          familiaId: "f1",
          papel: "adulto",
          flags: opcoes.flags ?? ["help_center_enabled"],
        },
      });
    }
    if (caminho === "ajuda/feedback") {
      enviados.push(rota.request().postDataJSON());
      return rota.fulfill({ status: 204 });
    }
    if (caminho === "ajuda/artigos") {
      const q = url.searchParams.get("q");
      return rota.fulfill({
        json: q ? INDICE.filter((a) => a.titulo.toLowerCase().includes(q.toLowerCase())) : INDICE,
      });
    }
    const slug = caminho.replace("ajuda/artigos/", "");
    const artigo = INDICE.find((a) => a.slug === slug);
    if (!artigo) return rota.fulfill({ status: slug === "quebrado" ? 500 : 404 });
    return rota.fulfill({
      json: { ...artigo, atualizadoEm: "2026-12-07", conteudo: CONTEUDO[slug] },
    });
  });
  return enviados;
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const semRolagemHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const tema of ["light", "dark"] as const) {
  test(`FFN-RF-031: índice por papel, sem violações de acessibilidade (${tema})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: tema });
    await simularApi(page);
    await page.goto("/ajuda");

    await expect(page.getByRole("heading", { name: "Para você" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Para todos" })).toBeVisible();
    await semViolacoesSerias(page);

    await page.getByRole("link", { name: "Guia do adulto" }).click();
    await expect(page.getByRole("heading", { name: "Tarefas" })).toBeVisible();
    await semViolacoesSerias(page);
  });
}

test("FFN-RF-031: artigo sem HTML arbitrário nem marcadores, com link interno", async ({
  page,
}) => {
  await simularApi(page);
  await page.goto("/ajuda/adulto/guia");

  await expect(page.getByRole("heading", { name: "Tarefas" })).toBeVisible();
  await expect(page.getByText("CAPTURA")).toHaveCount(0);
  expect(await page.evaluate(() => "injetado" in window)).toBe(false);

  await page.getByRole("article").getByRole("link", { name: "Primeiros passos" }).click();
  await expect(page).toHaveURL(/\/ajuda\/comum\/primeiros-passos$/);
  await expect(page.getByRole("heading", { name: "Como entrar" })).toBeVisible();
});

test('FFN-RF-031: "Isso ajudou?" envia resposta e comentário', async ({ page }) => {
  const enviados = await simularApi(page);
  await page.goto("/ajuda/adulto/guia");

  await page.getByRole("button", { name: "Não", exact: true }).click();
  await page.getByLabel("O que faltou? (opcional)").fill("Um exemplo");
  await page.getByRole("button", { name: "Enviar" }).click();

  await expect(page.getByText("Obrigado pelo retorno!")).toBeVisible();
  expect(enviados).toEqual([{ slug: "adulto/guia", ajudou: false, comentario: "Um exemplo" }]);
});

test("FFN-RF-031: busca sem resultado mostra aviso e mantém o índice", async ({ page }) => {
  await simularApi(page);
  await page.goto("/ajuda");

  await page.getByRole("link", { name: "Guia do adulto" }).waitFor();
  await page.keyboard.press("/");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.getByRole("searchbox").fill("xyzzy");

  await expect(page.getByText("Não achamos nada para essa busca.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Guia do adulto" })).toBeVisible();
});

test("FFN-22-CA-02: ajuda contextual abre e fecha sem perder o que foi digitado", async ({
  page,
}, info) => {
  await simularApi(page);
  await page.goto("/ajuda");
  await page.getByRole("searchbox").fill("guia");

  const botao = page.getByRole("button", { name: "Ajuda desta tela" });
  await botao.click();
  const painel = page.getByRole("dialog");
  await expect(painel.getByRole("heading", { name: "Como entrar" })).toBeVisible();
  if (info.project.name === "mobile") {
    expect(await painel.boundingBox()).toMatchObject({ x: 0, width: 375, height: 667 });
  }
  await semViolacoesSerias(page);

  await page.keyboard.press("Escape");
  await expect(painel).toHaveCount(0);
  await expect(botao).toBeFocused();
  await expect(page.getByRole("searchbox")).toHaveValue("guia");
});

test("FFN-22-CA-03: com a ajuda desligada, some o menu e aparece a mensagem", async ({ page }) => {
  await simularApi(page, { flags: [] });
  await page.goto("/ajuda");

  await expect(page.getByText("A Central de Ajuda está desligada.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ajuda", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ajuda desta tela" })).toHaveCount(0);
  await semViolacoesSerias(page);
});

test("FFN-T11: artigo de outro papel e artigo com erro têm mensagem própria", async ({ page }) => {
  await simularApi(page);

  await page.goto("/ajuda/administrador/guia");
  await expect(page.getByText("Este artigo não está disponível para você.")).toBeVisible();

  await page.goto("/ajuda/quebrado");
  await expect(page.getByText("Não conseguimos abrir este artigo.")).toBeVisible();
});

test("FFN-T11: sem internet, mostra o artigo já aberto", async ({ page, context }) => {
  await simularApi(page);
  await page.goto("/ajuda/adulto/guia");
  await page.getByRole("article").getByRole("link", { name: "Primeiros passos" }).click();
  await expect(page.getByRole("heading", { name: "Como entrar" })).toBeVisible();

  await context.setOffline(true);
  await page.unroute("**/api/v1/**");
  await page.route("**/api/v1/**", (rota) => rota.abort("internetdisconnected"));
  await page.goBack();

  await expect(page.getByText("Sem internet. Mostrando artigos salvos.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tarefas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sim" })).toBeDisabled();
});

test("FFN-12: sem rolagem horizontal, inclusive em 320 px", async ({ page }) => {
  await simularApi(page);
  for (const caminho of ["/", "/ajuda", "/ajuda/adulto/guia"]) {
    await page.goto(caminho);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await semRolagemHorizontal(page)).toBe(true);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await semRolagemHorizontal(page)).toBe(true);
  }
});
