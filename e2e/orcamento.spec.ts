/** FFN-T06-CA-01 / CA-05 / CA-06 / CA-07 — orçamento por categoria e mês (FFN-B-026). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const categoria = (id: string, nome: string, extra: object = {}) => ({
  id,
  nome,
  tipo: "despesa",
  paiId: null,
  arquivadaEm: null,
  ...extra,
});

const CATEGORIAS = [
  categoria("mercado", "Mercado"),
  categoria("feira", "Feira", { paiId: "mercado" }),
  categoria("lazer", "Lazer"),
  categoria("transporte", "Transporte"),
  categoria("saude", "Saúde"),
  categoria("antiga", "Antiga", { arquivadaEm: "2026-01-01T00:00:00Z" }),
  categoria("salario", "Salário", { tipo: "receita" }),
];

type Limites = Record<string, number>;
type Pedido = { metodo: string; caminho: string; corpo: unknown };

/** API simulada com memória; as regras são testadas em apps/api/test. */
async function abrir(
  page: Page,
  limites: Record<string, Limites>,
  consumos: Record<string, number>,
) {
  const enviados: Pedido[] = [];
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));

  await page.route("**/api/v1/**", async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    if (url.pathname === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (url.pathname === "/api/v1/categorias") return rota.fulfill({ json: CATEGORIAS });
    if (url.pathname === "/api/v1/metas") return rota.fulfill({ json: { metas: [] } });
    if (url.pathname === "/api/v1/meta-poupanca") {
      return rota.fulfill({ json: { percentual: null } });
    }
    if (url.pathname === "/api/v1/orcamentos" && pedido.method() === "GET") {
      const mes = url.searchParams.get("mes") ?? "";
      const doMes = limites[mes] ?? {};
      const ids = new Set([
        ...Object.keys(doMes),
        ...(mes === "2026-12" ? Object.keys(consumos) : []),
      ]);
      const itens = [...ids].map((categoriaId) => ({
        categoriaId,
        limiteCentavos: doMes[categoriaId] ?? null,
        consumoCentavos: mes === "2026-12" ? (consumos[categoriaId] ?? 0) : 0,
      }));
      return rota.fulfill({ json: { mes, itens } });
    }
    const corpo = pedido.postDataJSON() as {
      mes?: string;
      de?: string;
      para?: string;
      limites?: { categoriaId: string; limiteCentavos: number | null }[];
    };
    enviados.push({ metodo: pedido.method(), caminho: url.pathname, corpo });
    if (url.pathname === "/api/v1/orcamentos/copia") {
      const origem = limites[corpo.de ?? ""] ?? {};
      const destino = (limites[corpo.para ?? ""] ??= {});
      let copiados = 0;
      for (const [id, valor] of Object.entries(origem)) {
        if (!(id in destino)) {
          destino[id] = valor;
          copiados += 1;
        }
      }
      return rota.fulfill({ json: { copiados } });
    }
    const destino = (limites[corpo.mes ?? ""] ??= {});
    for (const { categoriaId, limiteCentavos } of corpo.limites ?? []) {
      if (limiteCentavos !== null && limiteCentavos < 0) return rota.fulfill({ status: 422 });
      if (limiteCentavos === null) delete destino[categoriaId];
      else destino[categoriaId] = limiteCentavos;
    }
    return rota.fulfill({ json: { mes: corpo.mes } });
  });

  await page.goto("/orcamento");
  await expect(page.getByRole("heading", { level: 1, name: "Orçamento" })).toBeVisible();
  await expect(page.getByLabel("Limite (R$) de Mercado")).toBeVisible();
  return { enviados };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const campo = (page: Page, nome: string) => page.getByLabel(`Limite (R$) de ${nome}`);
const linha = (page: Page, nome: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(nome, { exact: true }) });

test("FFN-T06-CA-01: definir o limite mostra o consumo contra o limite", async ({ page }) => {
  const { enviados } = await abrir(page, {}, { mercado: 120_000 });

  await expect(page.getByText("Defina quanto quer gastar em cada categoria.")).toBeVisible();
  await expect(page.getByLabel(/Limite \(R\$\) de (Antiga|Salário)/)).toHaveCount(0);
  await campo(page, "Mercado").fill("1.500");
  await campo(page, "Mercado").press("Enter");

  await expect(page.getByText("Orçamento salvo.")).toBeVisible();
  await expect(linha(page, "Mercado")).toContainText("R$ 1.200,00 de R$ 1.500,00 (80%)");
  await expect(linha(page, "Mercado").getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "80",
  );
  await expect
    .poll(() => enviados)
    .toEqual([
      {
        metodo: "PUT",
        caminho: "/api/v1/orcamentos",
        corpo: { mes: "2026-12", limites: [{ categoriaId: "mercado", limiteCentavos: 150_000 }] },
      },
    ]);
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-01: sair do campo salva e vazio remove o limite", async ({ page }) => {
  const { enviados } = await abrir(page, { "2026-12": { lazer: 40_000 } }, {});
  await campo(page, "Lazer").fill("");
  await campo(page, "Transporte").focus();

  await expect.poll(() => enviados.length).toBe(1);
  expect(enviados[0]?.corpo).toEqual({
    mes: "2026-12",
    limites: [{ categoriaId: "lazer", limiteCentavos: null }],
  });
  await expect(linha(page, "Lazer")).toContainText("sem limite");
});

test("FFN-T06-CA-05: 79% sem aviso; 80% e 100% perto do limite; 101% estourou", async ({
  page,
}) => {
  await abrir(
    page,
    { "2026-12": { mercado: 100_000, lazer: 100_000, transporte: 100_000, saude: 100_000 } },
    { mercado: 79_000, lazer: 80_000, transporte: 100_000, saude: 100_100 },
  );

  await expect(linha(page, "Mercado")).toContainText("(79%)");
  await expect(linha(page, "Mercado")).not.toContainText(/perto do limite|estourou/);
  await expect(linha(page, "Lazer")).toContainText("perto do limite");
  await expect(linha(page, "Lazer")).toContainText("(80%)");
  await expect(linha(page, "Transporte")).toContainText("perto do limite");
  await expect(linha(page, "Transporte")).toContainText("(100%)");
  await expect(linha(page, "Saúde")).toContainText("estourou");
  await expect(linha(page, "Saúde")).toContainText("(100%)");
  // O ícone acompanha o texto, nunca só a cor.
  await expect(linha(page, "Lazer").locator('[aria-hidden="true"]', { hasText: "⚠" })).toHaveCount(
    1,
  );
  await expect(linha(page, "Saúde").locator('[aria-hidden="true"]', { hasText: "✕" })).toHaveCount(
    1,
  );
  await expect(linha(page, "Saúde").getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "100",
  );
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-06: copiar o orçamento do mês anterior", async ({ page }) => {
  const { enviados } = await abrir(
    page,
    { "2026-11": { mercado: 150_000, lazer: 40_000 }, "2026-12": { mercado: 90_000 } },
    {},
  );
  await expect(page.getByText("Defina quanto quer gastar")).toHaveCount(0);
  await page.getByRole("button", { name: "Copiar orçamento do mês anterior" }).click();

  await expect(page.getByText("Orçamento copiado do mês anterior.")).toBeVisible();
  await expect(campo(page, "Lazer")).toHaveValue("400,00");
  await expect(campo(page, "Mercado")).toHaveValue("900,00");
  await expect
    .poll(() => enviados)
    .toEqual([
      {
        metodo: "POST",
        caminho: "/api/v1/orcamentos/copia",
        corpo: { de: "2026-11", para: "2026-12" },
      },
    ]);
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-06: o estado vazio também oferece copiar", async ({ page }) => {
  const { enviados } = await abrir(page, { "2026-11": { lazer: 40_000 } }, {});
  await page.getByRole("button", { name: "Copiar orçamento do mês anterior" }).click();
  await expect(campo(page, "Lazer")).toHaveValue("400,00");
  await expect.poll(() => enviados.length).toBe(1);
});

test("FFN-T06-CA-07: negativo mostra o erro e zero é aceito", async ({ page }) => {
  const { enviados } = await abrir(page, {}, {});
  await campo(page, "Lazer").fill("-10");
  await campo(page, "Lazer").press("Enter");

  await expect(page.getByText("Informe um valor igual ou maior que zero.")).toBeVisible();
  await expect(campo(page, "Lazer")).toHaveAttribute("aria-invalid", "true");
  await semViolacoesSerias(page);

  await campo(page, "Lazer").fill("0");
  await campo(page, "Lazer").press("Enter");
  await expect(page.getByText("Orçamento salvo.")).toBeVisible();
  await expect(page.getByText("Informe um valor igual ou maior que zero.")).toHaveCount(0);
  await expect
    .poll(() => enviados)
    .toEqual([
      {
        metodo: "PUT",
        caminho: "/api/v1/orcamentos",
        corpo: { mes: "2026-12", limites: [{ categoriaId: "lazer", limiteCentavos: 0 }] },
      },
    ]);
});

test("FFN-12: o orçamento cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, { "2026-12": { mercado: 100_000 } }, { mercado: 100_100 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const alturas = await page
    .getByRole("textbox")
    .evaluateAll((campos) => campos.map((c) => c.getBoundingClientRect().height));
  expect(Math.min(...alturas)).toBeGreaterThanOrEqual(44);
});

test("FFN-T06-CA-01: sem internet, o orçamento fica só para leitura", async ({ page, context }) => {
  await abrir(page, { "2026-12": { mercado: 100_000 } }, {});
  await context.setOffline(true);

  await expect(page.getByText("Sem internet. Mostrando os dados salvos.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Copiar orçamento do mês anterior" }),
  ).toBeDisabled();
});

test("FFN-T06-CA-08: o filho vê que a área é só para adultos", async ({ page }) => {
  await page.route("**/api/v1/**", (rota) =>
    new URL(rota.request().url()).pathname === "/api/v1/eu"
      ? rota.fulfill({ json: { usuarioId: "u2", papel: "filho", flags: [] } })
      : rota.fulfill({ status: 403 }),
  );
  await page.goto("/orcamento");

  await expect(page.getByText("Esta área é só para adultos.")).toBeVisible();
  await expect(page.getByLabel("Limite (R$) de Mercado")).toHaveCount(0);
  await semViolacoesSerias(page);
});

test("FFN-T06-CA-01: erro ao carregar permite tentar de novo", async ({ page }) => {
  let falhou = true;
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (caminho === "/api/v1/categorias") return rota.fulfill({ json: CATEGORIAS });
    if (caminho === "/api/v1/metas") return rota.fulfill({ json: { metas: [] } });
    if (caminho === "/api/v1/meta-poupanca") {
      return rota.fulfill({ json: { percentual: null } });
    }
    return falhou
      ? rota.fulfill({ status: 500 })
      : rota.fulfill({ json: { mes: "2026-12", itens: [] } });
  });
  await page.goto("/orcamento");

  await expect(page.getByText("Não conseguimos carregar o orçamento.")).toBeVisible();
  await semViolacoesSerias(page);
  falhou = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByLabel("Limite (R$) de Mercado")).toBeVisible();
});

test("FFN-T06-CA-07: acima do teto mostra a mensagem do limite máximo, sem enviar", async ({
  page,
}) => {
  const { enviados } = await abrir(page, {}, {});
  await campo(page, "Lazer").fill("100.000.000,01");
  await campo(page, "Lazer").press("Enter");

  await expect(page.getByText("O limite máximo é R$ 100.000.000,00.")).toBeVisible();
  await expect(page.getByText("Informe um valor igual ou maior que zero.")).toHaveCount(0);
  await expect(campo(page, "Lazer")).toHaveAttribute("aria-invalid", "true");
  expect(enviados).toEqual([]);
});

test("FFN-T06-CA-01: cada salvamento é anunciado de novo ao leitor de tela", async ({ page }) => {
  await abrir(page, {}, {});
  await page.evaluate(() => {
    const textos: string[] = [];
    (window as unknown as { __status: string[] }).__status = textos;
    new MutationObserver(() => {
      textos.push(document.querySelector('[role="status"]')?.textContent ?? "");
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

  await campo(page, "Lazer").fill("100");
  await campo(page, "Lazer").press("Enter");
  await expect(page.getByText("Orçamento salvo.")).toBeVisible();
  await campo(page, "Lazer").fill("200");
  await campo(page, "Lazer").press("Enter");
  await expect(linha(page, "Lazer")).toContainText("de R$ 200,00");

  // Entre dois "Orçamento salvo." o texto tem de ter passado por vazio, ou o leitor fica mudo.
  await expect
    .poll(async () => {
      const textos = await page.evaluate(
        () => (window as unknown as { __status: string[] }).__status,
      );
      const primeiro = textos.indexOf("Orçamento salvo.");
      const ultimo = textos.lastIndexOf("Orçamento salvo.");
      return primeiro >= 0 && ultimo > primeiro && textos.slice(primeiro, ultimo).includes("");
    })
    .toBe(true);
});

/** Retém cada PUT até o teste liberar, na ordem em que chegaram. */
async function reterPuts(page: Page) {
  const retidos: ((status?: number) => void)[] = [];
  await page.route("**/api/v1/orcamentos", async (rota) => {
    if (rota.request().method() !== "PUT") return rota.fallback();
    const status = await new Promise<number | undefined>((liberar) => retidos.push(liberar));
    return status === undefined ? rota.fallback() : rota.fulfill({ status });
  });
  return retidos;
}

/** Ida e volta pela interceptação: o que a página enviou antes já chegou ao teste. */
const sincronizar = (page: Page) =>
  page.evaluate(async () => {
    await fetch("/api/v1/categorias");
  });

async function confirmar(page: Page, nome: string, valor: string) {
  await campo(page, nome).fill(valor);
  await campo(page, nome).press("Enter");
}

test("FFN-T06-CA-25: a resposta atrasada não apaga o valor confirmado depois", async ({ page }) => {
  const limites: Record<string, Limites> = {};
  const { enviados } = await abrir(page, limites, {});
  const retidos = await reterPuts(page);

  await confirmar(page, "Lazer", "100");
  await confirmar(page, "Lazer", "200");
  await sincronizar(page);
  expect(retidos).toHaveLength(1);

  retidos[0]?.();
  await expect(linha(page, "Lazer")).toContainText("de R$ 100,00");
  await expect(campo(page, "Lazer")).toHaveValue("200");

  await expect.poll(() => retidos.length).toBe(2);
  retidos[1]?.();
  await expect(linha(page, "Lazer")).toContainText("de R$ 200,00");
  await expect(campo(page, "Lazer")).toHaveValue("200,00");
  expect(limites["2026-12"]).toEqual({ lazer: 20_000 });
  expect(enviados).toHaveLength(2);
});

test("FFN-T06-CA-25: a resposta não apaga o que ainda está sendo digitado", async ({ page }) => {
  const limites: Record<string, Limites> = {};
  await abrir(page, limites, {});
  const retidos = await reterPuts(page);

  await confirmar(page, "Lazer", "100");
  await campo(page, "Lazer").fill("25");
  await expect.poll(() => retidos.length).toBe(1);
  retidos[0]?.();

  await expect(linha(page, "Lazer")).toContainText("de R$ 100,00");
  await expect(campo(page, "Lazer")).toHaveValue("25");

  await campo(page, "Lazer").press("Enter");
  await expect.poll(() => retidos.length).toBe(2);
  retidos[1]?.();
  await expect(linha(page, "Lazer")).toContainText("de R$ 25,00");
  expect(limites["2026-12"]).toEqual({ lazer: 2_500 });
});

test("FFN-T06-CA-25: se o último envio falhar, voltar ao valor anterior é enviado", async ({
  page,
}) => {
  const limites: Record<string, Limites> = {};
  await abrir(page, limites, {});
  const retidos = await reterPuts(page);

  await confirmar(page, "Lazer", "100");
  await confirmar(page, "Lazer", "200");
  await expect.poll(() => retidos.length).toBe(1);
  retidos[0]?.();
  await expect.poll(() => retidos.length).toBe(2);
  retidos[1]?.(500);
  await expect(page.getByText("Não conseguimos salvar. Tente de novo.")).toBeVisible();
  await expect(campo(page, "Lazer")).toHaveValue("200");

  await confirmar(page, "Lazer", "");
  await expect.poll(() => retidos.length).toBe(3);
  retidos[2]?.();
  await expect(linha(page, "Lazer")).toContainText("sem limite");
  expect(limites["2026-12"]).toEqual({});
});

test("FFN-T06-CA-25: copiar continua atualizando o campo alterado e desfeito", async ({ page }) => {
  await abrir(page, { "2026-11": { lazer: 40_000 } }, {});
  await campo(page, "Lazer").fill("5");
  await campo(page, "Lazer").fill("");
  await page.getByRole("button", { name: "Copiar orçamento do mês anterior" }).click();

  await expect(campo(page, "Lazer")).toHaveValue("400,00");
});

test("FFN-T06-CA-25: sair da tela e voltar mantém um envio por vez, e desfazer vence", async ({
  page,
}) => {
  const limites: Record<string, Limites> = { "2026-12": { lazer: 5_000 } };
  await abrir(page, limites, {});
  const retidos = await reterPuts(page);

  await confirmar(page, "Lazer", "100");
  await expect.poll(() => retidos.length).toBe(1);
  await page.evaluate(() => {
    window.history.pushState(null, "", "/mais");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("heading", { level: 1, name: "Mais" })).toBeVisible();
  await page.goBack();
  await expect(campo(page, "Lazer")).toHaveValue("50,00");

  // Só passar pelo campo não regrava o valor lido antes de o envio pendente chegar.
  await campo(page, "Lazer").focus();
  await campo(page, "Transporte").focus();
  await confirmar(page, "Lazer", "50");
  await sincronizar(page);
  expect(retidos).toHaveLength(1);

  retidos[0]?.();
  await expect.poll(() => retidos.length).toBe(2);
  retidos[1]?.();
  await expect(campo(page, "Lazer")).toHaveValue("50,00");
  await expect.poll(() => limites["2026-12"]).toEqual({ lazer: 5_000 });
  expect(retidos).toHaveLength(2);
});

test("FFN-T06-CA-25: voltar ao valor pendente não esconde a falha do envio", async ({ page }) => {
  await abrir(page, {}, {});
  const retidos = await reterPuts(page);

  await confirmar(page, "Lazer", "100");
  await campo(page, "Lazer").fill("5");
  await confirmar(page, "Lazer", "100");
  await expect.poll(() => retidos.length).toBe(1);
  retidos[0]?.(500);

  await expect(page.getByText("Não conseguimos salvar. Tente de novo.")).toBeVisible();
});

test("FFN-T06-CA-25: sair da tela e voltar não põe dois envios em voo", async ({ page }) => {
  const limites: Record<string, Limites> = {};
  await abrir(page, limites, {});
  const retidos = await reterPuts(page);

  await confirmar(page, "Lazer", "100");
  await expect.poll(() => retidos.length).toBe(1);
  await page.evaluate(() => {
    window.history.pushState(null, "", "/mais");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("heading", { level: 1, name: "Mais" })).toBeVisible();
  await page.goBack();

  await confirmar(page, "Lazer", "200");
  await sincronizar(page);
  expect(retidos).toHaveLength(1);

  retidos[0]?.();
  await expect.poll(() => retidos.length).toBe(2);
  retidos[1]?.();
  await expect(linha(page, "Lazer")).toContainText("de R$ 200,00");
  await expect(campo(page, "Lazer")).toHaveValue("200,00");
  expect(limites["2026-12"]).toEqual({ lazer: 20_000 });
});
