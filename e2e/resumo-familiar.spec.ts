/** FFN-T09-CA-01 a CA-07 — resumo familiar, tela inicial do filho (B-033.4). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const DICA = "Guardar antes de gastar é um bom jeito de realizar os planos da família.";

/** Formato real de GET /api/v1/resumo-familiar. */
const RESUMO = {
  mes: "2026-12",
  valorPoupadoCentavos: 72_000,
  percentual: 12 as number | null,
  metaPoupancaPercentual: 15 as number | null,
  metas: [{ nome: "Viagem", progressoPercentual: 25, atingida: false }],
  dica: DICA,
};

async function abrir(
  page: Page,
  { papel = "filho", caminho = "/", resumo = RESUMO, status = 200 } = {},
) {
  const api = {
    papel,
    usuarioId: "u1",
    resumo,
    status,
    fora: false,
    /** Só o resumo fica sem rede; o /eu responde. */
    resumoFora: false,
    espera: undefined as Promise<void> | undefined,
  };
  await page.route("**/api/v1/**", async (rota) => {
    if (api.fora) return rota.abort("internetdisconnected");
    const url = new URL(rota.request().url()).pathname;
    if (url === "/api/v1/eu") {
      return rota.fulfill({
        json: { usuarioId: api.usuarioId, papel: api.papel, flags: ["help_center_enabled"] },
      });
    }
    if (url === "/api/v1/resumo-familiar") {
      if (api.resumoFora) return rota.abort("internetdisconnected");
      await api.espera;
      if (api.status !== 200) return rota.fulfill({ status: api.status });
      return rota.fulfill({ json: api.resumo });
    }
    if (url === "/api/v1/categorias") return rota.fulfill({ json: [] });
    if (url === "/api/v1/orcamentos") return rota.fulfill({ json: { mes: "2026-12", itens: [] } });
    if (url === "/api/v1/metas") return rota.fulfill({ json: { metas: [] } });
    if (url === "/api/v1/meta-poupanca") return rota.fulfill({ json: { percentual: null } });
    return rota.fulfill({ status: 404 });
  });
  await page.goto(caminho);
  return api;
}

const titulo = (page: Page) => page.getByRole("heading", { level: 1, name: "Resumo" });
const poupado = (page: Page) =>
  page.getByRole("region", { name: "Quanto a família poupou no mês" });
const barra = (page: Page, nome: string) =>
  page.getByRole("progressbar", { name: `Progresso de ${nome}` });
const menu = (page: Page) => page.getByRole("navigation", { name: "Principal" });

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const semRolagemHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const copias = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolver) => {
        const pedido = indexedDB.open("famfinance");
        pedido.onsuccess = () => {
          const chaves = pedido.result.transaction("copias").objectStore("copias").getAllKeys();
          chaves.onsuccess = () => resolver(chaves.result.map(String));
        };
      }),
  );

test("FFN-T09-CA-01: o filho abre o app e vê o valor poupado, as metas e a dica", async ({
  page,
}) => {
  await abrir(page);

  await expect(titulo(page)).toBeVisible();
  await expect(page.getByText("Oi!")).toBeVisible();
  await expect(poupado(page)).toContainText("R$ 720 (12%)");
  await expect(barra(page, "Viagem")).toHaveAttribute("aria-valuenow", "25");
  await expect(page.getByRole("main")).toContainText("25%");
  await expect(page.getByRole("main")).toContainText(DICA);
  await expect(menu(page).getByRole("link")).toHaveText(["Resumo", "Configurações", "Ajuda"]);
  await expect(page.getByRole("button", { name: "Ajuda desta tela" })).toBeVisible();
  // Somente leitura.
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await semViolacoesSerias(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await semViolacoesSerias(page);
});

test("FFN-T09-CA-03: a meta mostra só nome, progresso e se foi atingida", async ({ page }) => {
  await abrir(page, {
    resumo: {
      ...RESUMO,
      metas: [{ nome: "Bicicleta", progressoPercentual: 100, atingida: true }],
    },
  });

  await expect(barra(page, "Bicicleta")).toHaveAttribute("aria-valuetext", "100%");
  await expect(page.getByText("meta atingida")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Metas" }).getByRole("listitem"),
  ).toHaveText("Bicicleta100%✓ meta atingida");
});

test("FFN-T09-CA-04: meta da família, sem percentual e uso das reservas", async ({ page }) => {
  const api = await abrir(page);
  await expect(poupado(page)).toContainText("Meta da família: 15%");

  api.resumo = { ...RESUMO, percentual: null, metaPoupancaPercentual: null };
  await page.reload();
  await expect(poupado(page)).toContainText("R$ 720");
  await expect(poupado(page)).not.toContainText("%");

  api.resumo = { ...RESUMO, valorPoupadoCentavos: -5_050, percentual: null };
  await page.reload();
  await expect(poupado(page)).toContainText("Este mês a família usou R$ 50,50 das reservas");
});

test("FFN-T09-CA-07: meta que saiu da resposta não continua na tela", async ({ page }) => {
  const api = await abrir(page);
  await expect(barra(page, "Viagem")).toBeVisible();

  api.resumo = { ...RESUMO, metas: [] };
  await page.reload();
  await expect(poupado(page)).toBeVisible();
  await expect(page.getByText("Viagem")).toHaveCount(0);

  api.fora = true;
  await page.reload();
  await expect(poupado(page)).toBeVisible();
  await expect(page.getByText("Viagem")).toHaveCount(0);
});

test("FFN-T09-CA-01: carregando mostra o esqueleto", async ({ page }) => {
  let liberar = () => {};
  const espera = new Promise<void>((resolver) => (liberar = resolver));
  await page.route("**/api/v1/**", async (rota) => {
    if (new URL(rota.request().url()).pathname === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "filho", flags: [] } });
    }
    await espera;
    return rota.fulfill({ json: RESUMO });
  });
  await page.goto("/");

  await expect(page.getByRole("main").getByRole("status")).toHaveText("Carregando…");
  liberar();
  await expect(poupado(page)).toBeVisible();
});

test("FFN-T09-CA-01: sem metas nem dados no mês mostra o estado vazio", async ({ page }) => {
  await abrir(page, {
    resumo: {
      ...RESUMO,
      valorPoupadoCentavos: 0,
      percentual: null,
      metaPoupancaPercentual: null,
      metas: [],
    },
  });

  await expect(page.getByText("Ainda não há novidades por aqui.")).toBeVisible();
  await expect(poupado(page)).toHaveCount(0);
  await semViolacoesSerias(page);
});

test("FFN-T09-CA-01: erro permite tentar de novo sem o botão perder o foco", async ({ page }) => {
  const api = await abrir(page, { status: 500 });
  await expect(page.getByText("Não conseguimos carregar agora.")).toBeVisible();
  await semViolacoesSerias(page);

  let liberar = () => {};
  api.espera = new Promise<void>((resolver) => (liberar = resolver));
  api.status = 200;
  const botao = page.getByRole("button", { name: "Tentar de novo" });
  await botao.focus();
  await page.keyboard.press("Enter");

  await expect(botao).toHaveAttribute("aria-disabled", "true");
  await expect(botao).toBeFocused();
  liberar();
  await expect(poupado(page)).toBeVisible();
  await expect(titulo(page)).toBeFocused();
});

test("FFN-T09-CA-02: 403 mostra que não há acesso", async ({ page }) => {
  await abrir(page, { status: 403 });

  await expect(page.getByText("Você não tem acesso a esta área.")).toBeVisible();
  await expect(poupado(page)).toHaveCount(0);
});

test("FFN-T09-CA-01: reaberto sem internet, mostra o último resumo", async ({ page, context }) => {
  const api = await abrir(page);
  await expect(poupado(page)).toBeVisible();
  await expect.poll(() => copias(page)).toContain("/api/v1/resumo-familiar");

  api.fora = true;
  await page.reload();

  await expect(page.getByText("Sem internet. Mostrando o último resumo.")).toBeVisible();
  await expect(poupado(page)).toContainText("R$ 720 (12%)");
  await context.setOffline(true);
  await expect(barra(page, "Viagem")).toBeVisible();
  await semViolacoesSerias(page);

  api.fora = false;
  api.resumo = { ...RESUMO, valorPoupadoCentavos: 90_000, percentual: 15 };
  await context.setOffline(false);
  await expect(poupado(page)).toContainText("R$ 900 (15%)");
  await expect(page.getByText("Sem internet. Mostrando o último resumo.")).toHaveCount(0);
});

test("FFN-T09-CA-01: com o /eu respondendo e o resumo sem rede, mostra o último", async ({
  page,
}) => {
  const api = await abrir(page);
  await expect(poupado(page)).toBeVisible();

  api.resumoFora = true;
  await page.reload();

  await expect(page.getByText("Sem internet. Mostrando o último resumo.")).toBeVisible();
  await expect(poupado(page)).toContainText("R$ 720 (12%)");
});

test("FFN-T09-CA-06: quem vira filho não herda as cópias de adulto", async ({ page }) => {
  const api = await abrir(page, { papel: "adulto", caminho: "/orcamento" });
  await expect(page.getByRole("heading", { level: 2, name: "Metas" })).toBeVisible();
  await expect.poll(() => copias(page)).toContain("/api/v1/categorias");

  api.papel = "filho";
  await page.goto("/");

  await expect(poupado(page)).toBeVisible();
  expect(await copias(page)).not.toContain("/api/v1/categorias");
});

test("FFN-T09-CA-06: outro filho no aparelho não vê o resumo anterior", async ({ page }) => {
  const api = await abrir(page);
  await expect(poupado(page)).toBeVisible();

  api.usuarioId = "u2";
  api.resumoFora = true;
  await page.reload();

  await expect(page.getByText("Não conseguimos carregar agora.")).toBeVisible();
  expect(await copias(page)).not.toContain("/api/v1/resumo-familiar");
});

test("FFN-T09-CA-06: Sair apaga a cópia do resumo do aparelho", async ({ page }) => {
  await abrir(page);
  // Só depois da tela: abrir o banco antes do app o criaria sem as lojas.
  await expect(poupado(page)).toBeVisible();
  await expect.poll(() => copias(page)).toContain("/api/v1/resumo-familiar");

  await menu(page).getByRole("link", { name: "Configurações" }).click();
  await page.getByRole("button", { name: "Sair e apagar dados deste aparelho" }).click();
  await page.getByRole("button", { name: "Apagar e sair" }).click();
  await page.waitForURL("**/cdn-cgi/access/logout");

  expect(await copias(page)).not.toContain("/api/v1/resumo-familiar");
});

for (const papel of ["adulto", "administrador"]) {
  test(`FFN-T09-CA-01: ${papel} vê a pré-visualização a partir de Metas`, async ({ page }) => {
    await abrir(page, { papel, caminho: "/orcamento" });

    await page.getByRole("link", { name: "Ver o que os filhos veem" }).click();

    await expect(titulo(page)).toBeVisible();
    await expect(poupado(page)).toContainText("R$ 720 (12%)");
    await expect(barra(page, "Viagem")).toBeVisible();
    await semViolacoesSerias(page);
  });
}

test("FFN-T09-CA-01: o layout se ajusta ao tamanho e cabe em 320 px", async ({ page }, info) => {
  await abrir(page);
  const cartao = await poupado(page).boundingBox();
  const metas = await page.getByRole("region", { name: "Metas" }).boundingBox();
  if (info.project.name === "tablet") expect(metas!.x).toBeGreaterThan(cartao!.x);
  else expect(metas!.y).toBeGreaterThan(cartao!.y);
  if (info.project.name === "desktop") expect(cartao!.width).toBeLessThanOrEqual(640);

  await page.setViewportSize({ width: 320, height: 640 });
  expect(await semRolagemHorizontal(page)).toBe(true);
});
