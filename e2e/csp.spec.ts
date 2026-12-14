/** FFN-07 — as telas funcionam sob a CSP publicada (o preview serve o mesmo `_headers`). */
import { expect, test } from "@playwright/test";

test("FFN-07: nenhuma violação de CSP ao navegar e abrir a ajuda", async ({ page }) => {
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname.replace("/api/v1/", "");
    if (caminho === "eu") {
      return rota.fulfill({
        json: { usuarioId: "u1", familiaId: "f1", papel: "adulto", flags: ["help_center_enabled"] },
      });
    }
    const artigo = { slug: "adulto/guia", titulo: "Guia do adulto", papeis: ["adulto"], telas: [] };
    return rota.fulfill({
      json:
        caminho === "ajuda/artigos"
          ? [artigo]
          : { ...artigo, atualizadoEm: "2026-12-07", conteudo: "# Guia do adulto\n\nTexto." },
    });
  });

  const resposta = await page.goto("/ajuda");
  expect(resposta?.headers()["content-security-policy"]).toContain("default-src 'self'");

  await page.getByRole("button", { name: /ajuda desta tela/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // Fontes e ícones carregam depois do conteúdo.
  await page.waitForLoadState("networkidle");

  // Com o diálogo aberto, a página de trás não rola.
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");

  expect(violacoes).toEqual([]);
});
