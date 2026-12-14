/** FFN-RF-026 / FFN-T03-CA-04 — comprovantes pela tela (T-003.27). */
import { crc32 } from "node:zlib";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** PNG de 1 pixel. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** O mesmo PNG com um texto escondido antes do bloco final. */
function comMetadado(texto: string): Buffer {
  const dados = Buffer.from(`tEXtLocal\0${texto}`, "latin1");
  const numero = (valor: number) => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(valor);
    return bytes;
  };
  return Buffer.concat([
    PNG.subarray(0, -12),
    numero(dados.length - 4),
    dados,
    numero(crc32(dados)),
    PNG.subarray(-12),
  ]);
}

const LUZ = {
  id: "l1",
  tipo: "despesa",
  estado: "previsto",
  contaId: "c1",
  categoriaId: "k1",
  descricao: "Luz",
  valorCentavos: 100,
  vencimento: "2026-12-10",
  pagoEm: null,
  jurosDescontoCentavos: 0,
  anexos: [],
};

async function abrir(page: Page) {
  const pedidos: string[] = [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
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
      "/api/v1/lancamentos": { itens: [LUZ], proximoCursor: null },
    };
    if (caminho === "/api/v1/anexos/a1" && pedido.method() === "GET") {
      return rota.fulfill({ contentType: "image/png", body: PNG });
    }
    if (pedido.method() === "GET") return rota.fulfill({ json: respostas[caminho] ?? {} });
    pedidos.push(`${pedido.method()} ${caminho}`);
    if (pedido.method() === "DELETE") return rota.fulfill({ status: 204 });
    return rota.fulfill({
      status: 201,
      json: { id: "a1", lancamentoId: "l1", tipoMime: "image/png", tamanhoBytes: 2048 },
    });
  });
  await page.goto("/lancamentos");
  await page.getByRole("button", { name: "Luz" }).click();
  return { pedidos, violacoes };
}

const janela = (page: Page) => page.getByRole("dialog");
const campo = (page: Page) => janela(page).getByLabel("Anexar foto ou PDF");

test("FFN-RF-026: anexar sem metadados, ver e excluir", async ({ page }) => {
  const { pedidos, violacoes } = await abrir(page);
  await expect(janela(page).getByText(/dado de saúde/)).toBeVisible();
  // Guarda o que o app realmente manda, antes de ir para a rede.
  await page.evaluate(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (init?.body instanceof FormData) {
        const arquivo = init.body.get("arquivo") as File;
        (window as unknown as { enviado: string }).enviado = await arquivo.text();
      }
      return original(url, init);
    };
  });
  const original = comMetadado("SEGREDO");
  expect(original.includes("SEGREDO")).toBe(true);

  await campo(page).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: original });

  await expect(janela(page).getByText("Foto 1 · 2 KB")).toBeVisible();
  const enviado = await page.evaluate(() => (window as unknown as { enviado: string }).enviado);
  expect(enviado).toContain("PNG");
  expect(enviado).not.toContain("SEGREDO");

  await janela(page).getByRole("button", { name: "Ver Foto 1" }).click();
  await expect(janela(page).getByRole("img", { name: "Comprovante" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);

  await janela(page).getByRole("button", { name: "Excluir Foto 1" }).click();
  await janela(page).getByRole("button", { name: "Confirmar exclusão Foto 1" }).click();

  await expect(janela(page).getByText("Foto 1 · 2 KB")).toHaveCount(0);
  await expect
    .poll(() => pedidos)
    .toEqual(["POST /api/v1/lancamentos/l1/anexos", "DELETE /api/v1/anexos/a1"]);
  expect(violacoes).toEqual([]);
});

test("FFN-T03-CA-04: acima de 10 MB e HEIC não são enviados", async ({ page }) => {
  const { pedidos } = await abrir(page);

  await campo(page).setInputFiles({
    name: "grande.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(12 * 1024 * 1024),
  });
  await expect(janela(page).getByText("O arquivo passa do limite de 10 MB.")).toBeVisible();

  await campo(page).setInputFiles({
    name: "foto.heic",
    mimeType: "image/heic",
    buffer: Buffer.from("x"),
  });
  await expect(janela(page).getByText(/Fotos HEIC não são aceitas/)).toBeVisible();
  expect(pedidos).toEqual([]);
});
