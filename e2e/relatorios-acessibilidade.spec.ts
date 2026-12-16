/** FFN-T08-CA-12 — revisão de acessibilidade da release 0.33.0 (FFN-B-057). */
import AxeBuilder from "@axe-core/playwright";
import { ultimosMeses } from "@famfinance/core";
import { expect, test, type Page } from "@playwright/test";

const meses = ultimosMeses("2026-12", 12);
const respostas: Record<string, object> = {
  "categoria-orcamento": {
    mes: "2026-12",
    itens: [
      {
        categoriaId: "m",
        nome: "Mercado",
        arquivada: false,
        limiteCentavos: 100_000,
        gastoCentavos: 120_000,
        percentual: 120,
      },
    ],
  },
  "evolucao-12-meses": {
    mes: "2026-12",
    meses: meses.map((mes) => ({
      mes,
      receitasCentavos: 0,
      despesasCentavos: 0,
      poupadoCentavos: mes === "2026-12" ? -9_000 : 0,
    })),
  },
  saldos: {
    contas: [{ id: "c", nome: "Cartão azul", tipo: "cartao", saldoCentavos: -40_000 }],
    totalCentavos: -40_000,
  },
  "fluxo-projetado": {
    saldoInicialCentavos: 0,
    meses: [{ mes: "2026-12", receitasCentavos: 0, despesasCentavos: 100, saldoCentavos: -100 }],
  },
};

async function abrir(page: Page, falhar: () => boolean = () => false) {
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (falhar()) return rota.fulfill({ status: 500 });
    const json = respostas[caminho.replace("/api/v1/relatorios/", "")];
    return json === undefined ? rota.fulfill({ status: 404 }) : rota.fulfill({ json });
  });
  await page.goto("/relatorios");
}

const anuncio = (page: Page, texto: string) => page.getByRole("status").filter({ hasText: texto });

test("FFN-T08-CA-12: trocar de aba anuncia o relatório carregado", async ({ page }) => {
  await abrir(page);
  await expect(anuncio(page, "Relatório Por categoria carregado.")).toHaveCount(1);
  await page.getByRole("button", { name: "Saldos" }).click();
  await expect(anuncio(page, "Relatório Saldos carregado.")).toHaveCount(1);
});

test("FFN-T08-CA-12: exportar anuncia que o CSV foi gerado", async ({ page }) => {
  await abrir(page);
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  await expect(anuncio(page, "Arquivo CSV gerado.")).toHaveCount(1);
});

test("FFN-T08-CA-12: tentar de novo não perde o foco do teclado", async ({ page }) => {
  let falhou = true;
  await abrir(page, () => falhou);
  const tentar = page.getByRole("button", { name: "Tentar de novo" });
  await expect(tentar).toBeVisible();
  falhou = false;
  await tentar.press("Enter");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("region", { name: "Relatório Por categoria" })).toBeFocused();
});

test("FFN-T08-CA-12: valor poupado negativo tem texto, não só a barra", async ({ page }) => {
  await abrir(page);
  await page.getByRole("button", { name: "Evolução 12 meses" }).click();
  await expect(
    page.getByRole("img", { name: /^Dezembro de 2026, poupado: .*, negativo$/ }),
  ).toBeVisible();
  const lista = page.getByRole("list", { name: "Evolução mês a mês" });
  await expect(lista.getByText("negativo", { exact: false })).toHaveCount(1);
});

test("FFN-T08-CA-12: as 4 abas não têm violação séria no tema escuro", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await abrir(page);
  for (const aba of ["Por categoria", "Evolução 12 meses", "Saldos", "Fluxo projetado"]) {
    await page.getByRole("button", { name: aba }).click();
    await expect(page.getByRole("table")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serias.map((v) => `${aba} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  }
});
