/** FFN-T10-CA-20 a CA-24 — "Este aparelho" em Configurações (FFN-B-036). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SAIR = "**/cdn-cgi/access/logout";

interface Opcoes {
  papel?: string;
  /** Resposta do /sync: sem ela, o envio falha como se a API estivesse fora. */
  sync?: "criada";
}

async function abrir(page: Page, { papel = "adulto", sync }: Opcoes = {}) {
  // Semeia só na primeira página: o script roda a cada navegação e repunha a chave depois da limpeza.
  await page.addInitScript(() => {
    if (sessionStorage.getItem("semeado")) return;
    sessionStorage.setItem("semeado", "1");
    localStorage.setItem("ffn.ultimaConta", "c2");
  });
  await page.route("**/api/v1/**", (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", familiaId: "f1", papel, flags: [] } });
    }
    if (caminho === "/api/v1/sync") {
      if (sync === undefined) return rota.fulfill({ status: 503 });
      const lote = rota.request().postDataJSON() as { clientId: string }[];
      return rota.fulfill({
        json: lote.map(({ clientId }) => ({ clientId, resultado: "criada" })),
      });
    }
    return rota.fulfill({ status: 404 });
  });
  await page.route(SAIR, (rota) => rota.fulfill({ contentType: "text/html", body: "<p>Saiu</p>" }));
  await page.goto("/configuracoes");
}

/** Deixa uma despesa de u1 na fila do aparelho, como se tivesse sido lançada offline. */
async function guardarDespesa(page: Page, clientId: string) {
  await page.evaluate(async (id) => {
    const banco = await new Promise<IDBDatabase>((resolver, rejeitar) => {
      const pedido = indexedDB.open("famfinance", 1);
      // Mesmos stores do app: abrir antes dele não pode deixar o banco sem eles.
      pedido.onupgradeneeded = () => {
        pedido.result.createObjectStore("copias");
        pedido.result.createObjectStore("fila");
      };
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rejeitar(new Error("indexeddb"));
    });
    const despesa = {
      clientId: id,
      criadoEm: "2026-12-08T15:00:00.000Z",
      payload: {
        tipo: "despesa",
        contaId: "c1",
        categoriaId: "k1",
        valorCentavos: 1000,
        vencimento: "2026-12-08",
        pagoEm: "2026-12-08",
      },
    };
    await new Promise<void>((resolver) => {
      const tx = banco.transaction("fila", "readwrite");
      tx.objectStore("fila").put({ usuarioId: "u1", despesa, recusada: false }, id);
      tx.oncomplete = () => resolver();
    });
  }, clientId);
  await page.reload();
}

const pedir = (page: Page) =>
  page.getByRole("button", { name: "Sair e apagar dados deste aparelho" });
const titulo = (page: Page, nome: string) => page.getByRole("heading", { level: 2, name: nome });

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => v.id)).toEqual([]);
}

for (const papel of ["adulto", "filho"]) {
  test(`FFN-T10-CA-20: ${papel} vê só Este aparelho, apaga sem pendências e sai`, async ({
    page,
  }) => {
    await abrir(page, { papel });
    await expect(page.getByRole("heading", { level: 1, name: "Configurações" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Membros" })).toHaveCount(0);

    await pedir(page).click();
    await expect(titulo(page, "Apagar os dados deste aparelho?")).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await page.getByRole("button", { name: "Apagar e sair" }).click();

    await page.waitForURL("**/cdn-cgi/access/logout");
    expect(await page.evaluate(() => localStorage.getItem("ffn.ultimaConta"))).toBeNull();
  });
}

test("administrador abre Este aparelho como aba de Configurações", async ({ page }) => {
  await abrir(page, { papel: "administrador" });

  await page.getByRole("button", { name: "Este aparelho" }).click();
  await expect(pedir(page)).toBeVisible();
});

test("FFN-T10-CA-21: com internet, envia a fila antes de apagar", async ({ page }) => {
  await abrir(page, { sync: "criada" });
  await guardarDespesa(page, "01JEXEMPLO0000000000000001");

  await pedir(page).click();
  await page.getByRole("button", { name: "Apagar e sair" }).click();

  await page.waitForURL("**/cdn-cgi/access/logout");
});

test("FFN-T10-CA-22: despesas não enviadas pedem confirmação separada e nada é apagado antes", async ({
  page,
}) => {
  await abrir(page);
  await guardarDespesa(page, "01JEXEMPLO0000000000000002");

  await pedir(page).click();
  await page.getByRole("button", { name: "Apagar e sair" }).click();
  await expect(titulo(page, "Despesas não enviadas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar" })).toBeFocused();
  // A faixa "Guardado no aparelho" mostra a mesma frase; aqui vale a do cartão.
  await expect(
    page.getByRole("region", { name: "Despesas não enviadas" }).getByText("1 despesa ainda não foi enviada"),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ffn.ultimaConta"))).toBe("c2");

  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(pedir(page)).toBeVisible();

  await pedir(page).click();
  await page.getByRole("button", { name: "Apagar e sair" }).click();
  await page.getByRole("button", { name: "Apagar mesmo assim" }).click();
  await page.waitForURL("**/cdn-cgi/access/logout");
});

test("FFN-T10-CA-23: sem internet apaga e avisa como encerrar a sessão depois", async ({
  page,
  context,
}) => {
  await abrir(page);
  await context.setOffline(true);

  await expect(page.getByText("Sem internet.")).toBeVisible();
  await pedir(page).click();
  await page.getByRole("button", { name: "Apagar e sair" }).click();

  await expect(page.getByRole("region", { name: "Dados apagados" }).getByRole("status")).toContainText(
    "Dados apagados. Ao voltar a ter internet, toque em Sair de novo para encerrar a sessão.",
  );
  expect(await page.evaluate(() => localStorage.getItem("ffn.ultimaConta"))).toBeNull();
});

test("FFN-T10-CA-24: limpeza que falha mostra o erro e não diz que apagou", async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.clear = () => {
      throw new DOMException("recusado", "InvalidStateError");
    };
  });

  await pedir(page).click();
  await page.getByRole("button", { name: "Apagar e sair" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Erro: não foi possível apagar os dados deste aparelho.",
  );
  await expect(page.getByText("Dados apagados")).toHaveCount(0);
});

for (const esquema of ["light", "dark"] as const) {
  test(`Este aparelho sem violações sérias de acessibilidade (${esquema})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema });
    await abrir(page);

    await semViolacoesSerias(page);
    await pedir(page).click();
    await semViolacoesSerias(page);
    await page.getByRole("button", { name: "Apagar e sair" }).click();
    await page.waitForURL("**/cdn-cgi/access/logout");
  });
}
