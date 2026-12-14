/** FFN-T13 — "Solicitar acesso / Aguardando autorização" para quem não é membro (T-002.5). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

interface Pedido {
  status: "pendente" | "rejeitada" | "expirada";
  criadoEm: string;
  expiraEm: string;
}

const PENDENTE: Pedido = {
  status: "pendente",
  criadoEm: "2026-12-09T12:00:00.000Z",
  expiraEm: "2026-12-16T12:00:00.000Z",
};
/** Recusado agora há pouco: o servidor ainda segura o novo pedido por 24 h. */
const REJEITADA: Pedido = {
  status: "rejeitada",
  criadoEm: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  expiraEm: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
};
/** Recusado há dois dias: já pode pedir de novo. */
const REJEITADA_ANTIGA: Pedido = {
  status: "rejeitada",
  criadoEm: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  expiraEm: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
};
const EXPIRADA: Pedido = {
  status: "expirada",
  criadoEm: "2026-11-20T12:00:00.000Z",
  expiraEm: "2026-11-27T12:00:00.000Z",
};

interface Opcoes {
  pedido?: Pedido;
  /** Resposta do próximo POST; sem ela, cria o pedido pendente. */
  post?: { status: number; codigo?: string };
}

/** API simulada com memória; os contratos são testados em apps/api/test. */
async function abrir(page: Page, { pedido, post }: Opcoes = {}) {
  const estado: {
    pedido: Pedido | undefined;
    posts: unknown[];
    /** Muda a próxima resposta do /eu: virou membro ou falha com o status dado. */
    eu?: "membro" | number;
  } = { pedido, posts: [] };
  await page.route("**/api/v1/**", (rota) => {
    const requisicao = rota.request();
    const caminho = new URL(requisicao.url()).pathname;
    if (caminho === "/api/v1/eu") {
      if (estado.eu === "membro") {
        return rota.fulfill({ json: { usuarioId: "u1", papel: "adulto", flags: [] } });
      }
      if (typeof estado.eu === "number") return rota.fulfill({ status: estado.eu });
      const corpo = estado.pedido
        ? { semCadastro: true, solicitacao: estado.pedido }
        : { semCadastro: true };
      return rota.fulfill({ json: corpo });
    }
    if (caminho === "/api/v1/acesso/solicitacoes" && requisicao.method() === "POST") {
      estado.posts.push(requisicao.postDataJSON());
      if (post) {
        return rota.fulfill({
          status: post.status,
          contentType: "application/problem+json",
          body: JSON.stringify({ type: "about:blank", status: post.status, codigo: post.codigo }),
        });
      }
      estado.pedido = PENDENTE;
      return rota.fulfill({ status: 201, json: PENDENTE });
    }
    return rota.fulfill({ status: 403, json: { codigo: "sem_permissao" } });
  });
  await page.goto("/");
  return estado;
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => v.id)).toEqual([]);
}

const titulo = (page: Page, nome: string) => page.getByRole("heading", { level: 1, name: nome });

test("FFN-T13-CA-01: sem pedido, pede acesso e passa a aguardar autorização", async ({ page }) => {
  const estado = await abrir(page);

  await expect(titulo(page, "Solicitar acesso")).toBeFocused();
  await expect(page.getByText("Seu e-mail ainda não tem acesso à família.")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByText(/@|R\$/)).toHaveCount(0);
  await semViolacoesSerias(page);

  const pedir = page.getByRole("button", { name: "Solicitar acesso" });
  const caixa = await pedir.boundingBox();
  expect(caixa?.height).toBeGreaterThanOrEqual(44);
  await pedir.click();

  await expect(titulo(page, "Aguardando autorização")).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Pedido enviado." })).toContainText(
    "volte aqui para ver se foi autorizado",
  );
  await expect(page.getByText(/^Pedido feito em /)).toBeVisible();
  await expect(page.getByText(/^Vale até /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Solicitar acesso" })).toHaveCount(0);
  await expect(page.getByText(/avisaremos/i)).toHaveCount(0);
  expect(estado.posts).toEqual([{}]);
  await semViolacoesSerias(page);
});

test("FFN-T13-CA-03: pendente não pede de novo; Atualizar consulta o status", async ({ page }) => {
  const estado = await abrir(page, { pedido: PENDENTE });
  await expect(titulo(page, "Aguardando autorização")).toBeFocused();

  await page.getByRole("button", { name: "Atualizar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "continua aguardando" })).toBeVisible();

  estado.pedido = { ...PENDENTE, status: "rejeitada" };
  await page.getByRole("button", { name: "Atualizar" }).click();
  await expect(titulo(page, "Pedido não autorizado")).toBeFocused();
  expect(estado.posts).toEqual([]);
});

test("FFN-T13-CA-03: rejeitado há menos de 24 h, Pedir de novo fica inativo até a hora", async ({
  page,
}) => {
  const estado = await abrir(page, { pedido: REJEITADA });
  await expect(page.getByText("Seu pedido não foi autorizado.")).toBeVisible();
  await expect(page.getByText(/^Você pode pedir de novo a partir de /)).toBeVisible();
  await expect(page.getByText(/Vale até/)).toHaveCount(0);

  const pedir = page.getByRole("button", { name: "Pedir de novo" });
  await expect(pedir).toHaveAttribute("aria-disabled", "true");
  await pedir.click({ force: true });
  expect(estado.posts).toEqual([]);
  await semViolacoesSerias(page);
});

test("FFN-T13-CA-03: limite de pendentes da família aparece sem Tentar de novo", async ({
  page,
}) => {
  await abrir(page, { pedido: REJEITADA_ANTIGA, post: { status: 429, codigo: "limite" } });
  await expect(page.getByText("Você já pode pedir de novo.")).toBeVisible();

  await page.getByRole("button", { name: "Pedir de novo" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Há muitos pedidos aguardando o administrador da família.",
  );
  await expect(page.getByRole("button", { name: "Tentar de novo" })).toHaveCount(0);
});

test("FFN-T13-CA-03: 409 de pedido já pendente avisa e mostra a espera", async ({ page }) => {
  const estado = await abrir(page, { post: { status: 409, codigo: "pedido_pendente" } });
  const pedir = page.getByRole("button", { name: "Solicitar acesso" });
  // Só depois da primeira consulta do /eu a resposta simulada muda.
  await expect(pedir).toBeVisible();
  estado.pedido = PENDENTE;
  await pedir.click();

  await expect(titulo(page, "Aguardando autorização")).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Você já tem um pedido" })).toHaveText(
    "Você já tem um pedido aguardando autorização.",
  );
});

test("409 seguido de falha do /eu mantém o aviso de pedido já pendente", async ({ page }) => {
  const estado = await abrir(page, { post: { status: 409, codigo: "pedido_pendente" } });
  const pedir = page.getByRole("button", { name: "Solicitar acesso" });
  // Só depois da primeira consulta do /eu a resposta simulada muda.
  await expect(pedir).toBeVisible();
  estado.eu = 500;
  await pedir.click();

  await expect(page.getByRole("alert")).toContainText("Não conseguimos atualizar o status agora.");
  await expect(
    page.getByRole("status").filter({ hasText: "Você já tem um pedido aguardando autorização." }),
  ).toBeVisible();
});

test("Atualizar: quem virou membro entra na casca do app sem recarregar a página", async ({
  page,
}) => {
  const estado = await abrir(page, { pedido: PENDENTE });
  await expect(titulo(page, "Aguardando autorização")).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { marcaT13: boolean }).marcaT13 = true;
  });

  estado.eu = "membro";
  await page.getByRole("button", { name: "Atualizar" }).click();

  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
  await expect(titulo(page, "Aguardando autorização")).toHaveCount(0);
  const semRecarga = await page.evaluate(
    () => (window as unknown as { marcaT13?: boolean }).marcaT13 === true,
  );
  expect(semRecarga).toBe(true);
});

test("Atualizar com sessão vencida (401) orienta a entrar de novo, sem Tentar de novo", async ({
  page,
}) => {
  const estado = await abrir(page, { pedido: PENDENTE });
  await expect(titulo(page, "Aguardando autorização")).toBeVisible();

  estado.eu = 401;
  await page.getByRole("button", { name: "Atualizar" }).click();

  await expect(page.getByRole("alert")).toContainText("Sua sessão expirou.");
  await expect(page.getByRole("button", { name: "Tentar de novo" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Entrar de novo" })).toBeVisible();
});

test("FFN-T13-CA-04: pedido vencido permite pedir de novo", async ({ page }) => {
  const estado = await abrir(page, { pedido: EXPIRADA });
  await expect(titulo(page, "Pedido vencido")).toBeFocused();
  await expect(page.getByText("Seu pedido venceu.")).toBeVisible();

  await page.getByRole("button", { name: "Pedir de novo" }).click();

  await expect(titulo(page, "Aguardando autorização")).toBeFocused();
  expect(estado.posts).toHaveLength(1);
});

test("erro do servidor mostra alerta com Tentar de novo", async ({ page }) => {
  await abrir(page, { post: { status: 500 } });
  await page.getByRole("button", { name: "Solicitar acesso" }).click();
  await expect(page.getByRole("alert")).toContainText("Não conseguimos enviar o pedido agora.");
  await expect(page.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  await semViolacoesSerias(page);
});

test("offline: botões inativos com aria-disabled e aviso", async ({ page }) => {
  const estado = await abrir(page);
  await expect(page.getByRole("button", { name: "Sair" })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    window.dispatchEvent(new Event("offline"));
  });

  await expect(page.getByText("Sem internet. Tente de novo quando voltar.")).toBeVisible();
  const pedir = page.getByRole("button", { name: "Solicitar acesso" });
  await expect(pedir).toHaveAttribute("aria-disabled", "true");
  // O Playwright trata aria-disabled como inativo; force confirma que o clique é ignorado.
  await pedir.click({ force: true });
  expect(estado.posts).toEqual([]);
  await expect(page.getByRole("button", { name: "Sair" })).toHaveAttribute("aria-disabled", "true");
  await semViolacoesSerias(page);
});

test("FFN-T13-CA-06: Sair apaga os dados do aparelho antes de encerrar a sessão", async ({
  page,
}) => {
  await page.route("**/cdn-cgi/access/logout", (rota) =>
    rota.fulfill({ contentType: "text/html", body: "<p>Saiu</p>" }),
  );
  // Semeia só na primeira página: o script roda a cada navegação e repunha a chave depois da limpeza.
  await page.addInitScript(() => {
    if (sessionStorage.getItem("semeado")) return;
    sessionStorage.setItem("semeado", "1");
    localStorage.setItem("ffn.ultimaConta", "c2");
  });
  await abrir(page);

  await page.getByRole("button", { name: "Sair" }).click();

  await page.waitForURL("**/cdn-cgi/access/logout");
  expect(await page.evaluate(() => localStorage.getItem("ffn.ultimaConta"))).toBeNull();
});

test("FFN-T13-CA-06: se a limpeza falhar, mostra o erro e mantém o botão Sair", async ({
  page,
}) => {
  await abrir(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.clear = () => {
      throw new DOMException("recusado", "InvalidStateError");
    };
  });

  await page.getByRole("button", { name: "Sair" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Não foi possível apagar os dados deste aparelho.",
  );
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  await semViolacoesSerias(page);
});

test("ajuda contextual abre pelo botão e pela tecla ?", async ({ page }) => {
  await abrir(page);
  const ajuda = page.getByRole("button", { name: "Ajuda desta tela" });
  await ajuda.click();
  await expect(ajuda).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/O pedido vale 7 dias/)).toBeVisible();
  await page.keyboard.press("?");
  await expect(ajuda).toHaveAttribute("aria-expanded", "false");
});

test("tema escuro e reflow em 320 px sem violações", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, { pedido: PENDENTE });
  await expect(titulo(page, "Aguardando autorização")).toBeVisible();
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(320);
  await semViolacoesSerias(page);
});
