/** FFN-T08-CA-03 / CA-08 / CA-09 — exportar o relatório exibido em CSV (FFN-B-046). */
import { readFile } from "node:fs/promises";

import {
  percentualDoLimite,
  type RelatorioCategoriaOrcamento,
  type RelatorioSaldos,
} from "@famfinance/core";
import { expect, test, type Page } from "@playwright/test";

const item = (
  categoriaId: string,
  nome: string,
  gastoCentavos: number,
  limiteCentavos: number | null,
): RelatorioCategoriaOrcamento["itens"][number] => ({
  categoriaId,
  nome,
  arquivada: false,
  limiteCentavos,
  gastoCentavos,
  percentual: percentualDoLimite(gastoCentavos, limiteCentavos),
});
const categorias: RelatorioCategoriaOrcamento = {
  mes: "2026-12",
  itens: [item("c1", "=Mercado", 120_000, 150_000), item("c2", "Lazer", 30_000, null)],
};
const saldos: RelatorioSaldos = {
  contas: [{ id: "cc", nome: "Cartão azul", tipo: "cartao", saldoCentavos: -40_005 }],
  totalCentavos: -40_005,
};

async function abrir(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-08T15:00:00Z"));
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
    }
    if (caminho === "/api/v1/relatorios/categoria-orcamento")
      return rota.fulfill({ json: categorias });
    if (caminho === "/api/v1/relatorios/saldos") return rota.fulfill({ json: saldos });
    return rota.fulfill({ status: 404 });
  });
  await page.goto("/relatorios");
}

async function baixar(page: Page): Promise<{ nome: string; texto: string }> {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  const arquivo = await download;
  const caminho = await arquivo.path();
  return { nome: arquivo.suggestedFilename(), texto: await readFile(caminho, "utf8") };
}

test("FFN-T08-CA-03 e CA-08: o CSV tem as linhas da tabela, com BOM, ponto e vírgula e fórmula neutralizada", async ({
  page,
}) => {
  await abrir(page);
  await expect(page.getByRole("table")).toBeVisible();

  const { nome, texto } = await baixar(page);

  expect(nome).toBe("relatorio-categoria-2026-12.csv");
  expect(texto.startsWith("﻿")).toBe(true);
  expect(texto.slice(1).split("\r\n")).toEqual([
    "Categoria;Gasto;Limite;%;Situação",
    "'=Mercado;1200,00;1500,00;80;perto do limite",
    "Lazer;300,00;;;sem limite",
    "",
  ]);
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(3);
});

test("FFN-T08-CA-03: a aba de saldos exporta com o nome do mês atual e o total", async ({
  page,
}) => {
  await abrir(page);
  await page.getByRole("button", { name: "Saldos" }).click();
  await expect(page.getByRole("table")).toBeVisible();

  const { nome, texto } = await baixar(page);

  expect(nome).toBe("relatorio-saldos-2026-12.csv");
  expect(texto.slice(1).split("\r\n")).toEqual([
    "Conta;Tipo;Saldo",
    "Cartão azul;Cartão;-400,05",
    "Total;;-400,05",
    "",
  ]);
});

test("FFN-T08-CA-09: sem internet o botão Exportar fica desligado e o aviso aparece", async ({
  page,
  context,
}) => {
  await abrir(page);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("button", { name: "Exportar CSV" })).toBeEnabled();

  await context.setOffline(true);

  await expect(
    page.getByText("Sem internet. Este relatório pode estar desatualizado."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Exportar CSV" })).toBeDisabled();
});
