/** FFN-ADR-009 — app instalável no build publicado (T-003.19). */
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

test("FFN-ADR-009: manifest com credenciais e ícones que existem", async ({ page, request }) => {
  await page.goto("/");
  const link = page.locator('link[rel="manifest"]');
  await expect(link).toHaveAttribute("crossorigin", "use-credentials");

  const manifest = (await (await request.get("/manifest.webmanifest")).json()) as {
    display: string;
    icons: { src: string; purpose: string }[];
  };
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((i) => i.purpose).sort()).toEqual([
    "any",
    "any",
    "maskable",
    "maskable",
  ]);
  for (const { src } of manifest.icons) {
    expect((await request.get(src)).headers()["content-type"]).toBe("image/png");
  }
});

test("FFN-ADR-009: depois da primeira visita, o app abre sem internet", async ({
  page,
  context,
}) => {
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  const guardados = await page.evaluate(async () => {
    const [nome = ""] = await caches.keys();
    const pedidos = await (await caches.open(nome)).keys();
    return pedidos.map((pedido) => new URL(pedido.url).pathname);
  });
  expect(guardados).toContain("/");
  expect(guardados.filter((caminho) => caminho.startsWith("/api/"))).toEqual([]);

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByText("Sem internet. Conecte-se e recarregue a página.")).toBeVisible();
  expect(violacoes).toEqual([]);
});
