/** FFN-RF-024 / FFN-T10 — membros da família. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Membro = { id: string; nome: string; email: string; papel: string; ativo: boolean };

const EU: Membro = {
  id: "u1",
  nome: "Rui",
  email: "rui@example.com",
  papel: "administrador",
  ativo: true,
};
const ANA: Membro = {
  id: "u2",
  nome: "Ana",
  email: "ana@example.com",
  papel: "adulto",
  ativo: true,
};

interface Opcoes {
  papel?: string;
  /** Status de erro das próximas gravações. */
  falhas?: number[];
}

/** API simulada com memória; os contratos dela são testados em apps/api/test. */
async function abrir(page: Page, { papel = "administrador", falhas = [] }: Opcoes = {}) {
  const membros = [{ ...EU }, { ...ANA }];
  const enviados: { metodo: string; caminho: string; corpo: Record<string, unknown> }[] = [];
  const violacoes: string[] = [];
  const consultasDeSolicitacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });

  await page.route("**/api/v1/**", (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({ json: { usuarioId: "u1", familiaId: "f1", papel, flags: [] } });
    }
    if (caminho === "/api/v1/acesso/solicitacoes") {
      consultasDeSolicitacoes.push(caminho);
      return rota.fulfill({ json: [] });
    }
    if (pedido.method() === "GET") return rota.fulfill({ json: membros });

    const corpo = pedido.postDataJSON() as Record<string, unknown>;
    enviados.push({ metodo: pedido.method(), caminho, corpo });
    const falha = falhas.shift();
    if (falha !== undefined) return rota.fulfill({ status: falha });
    if (pedido.method() === "POST") {
      const novo = { id: "u3", nome: "bia", ativo: true, ...corpo } as Membro;
      membros.push(novo);
      return rota.fulfill({ status: 201, json: novo });
    }
    const alvo = membros.find((m) => caminho.endsWith(`/${m.id}`));
    Object.assign(alvo ?? {}, corpo);
    return rota.fulfill({ json: alvo });
  });

  await page.goto("/configuracoes");
  return { enviados, violacoes, consultasDeSolicitacoes };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const janela = (page: Page) => page.getByRole("dialog");
const linha = (page: Page, texto: string) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: texto });
const cadastrar = (page: Page) => page.getByRole("button", { name: "Cadastrar membro" });
const salvar = (page: Page) => janela(page).getByRole("button", { name: "Salvar" }).click();

test("FFN-T10-CA-01: cadastrar um membro e avisar sobre o Access", async ({ page }) => {
  const { enviados, violacoes } = await abrir(page);
  await expect(linha(page, "ana@example.com")).toContainText("Adulto");

  await cadastrar(page).click();
  await janela(page).getByLabel("E-mail").fill("bia@example.com");
  await janela(page).getByLabel("Papel").selectOption("filho");
  await semViolacoesSerias(page);
  await salvar(page);

  await expect(page.getByText("bia@example.com cadastrado.")).toBeVisible();
  await expect(page.getByText("política Allow do Cloudflare Access")).toBeVisible();
  await expect(linha(page, "bia@example.com")).toContainText("Filho");
  expect(enviados).toEqual([
    {
      metodo: "POST",
      caminho: "/api/v1/membros",
      corpo: { email: "bia@example.com", papel: "filho" },
    },
  ]);
  await semViolacoesSerias(page);
  expect(violacoes).toEqual([]);
});

test("FFN-T10: e-mail inválido e repetido são apontados", async ({ page }) => {
  const { enviados } = await abrir(page, { falhas: [409] });
  await cadastrar(page).click();
  await janela(page).getByLabel("E-mail").fill("bia");
  await salvar(page);
  await expect(janela(page).getByText("Esse e-mail não parece válido.")).toBeVisible();
  expect(enviados).toEqual([]);

  await janela(page).getByLabel("E-mail").fill("ana@example.com");
  await salvar(page);
  await expect(janela(page).getByText("Já existe um membro com esse e-mail.")).toBeVisible();
});

test("FFN-T10-CA-13 e CA-14: trocar e-mail e papel envia só o que mudou", async ({ page }) => {
  const { enviados } = await abrir(page);
  await page.getByRole("button", { name: "Editar Ana" }).click();
  await janela(page).getByLabel("E-mail").fill("ana.nova@example.com");
  await janela(page).getByLabel("Papel").selectOption("administrador");
  await salvar(page);

  await expect(page.getByText("Alteração salva.")).toBeVisible();
  await expect(linha(page, "ana.nova@example.com")).toContainText("Administrador");
  await expect(page.getByText("política Allow do Cloudflare Access")).toBeVisible();
  expect(enviados).toEqual([
    {
      metodo: "PATCH",
      caminho: "/api/v1/membros/u2",
      corpo: { email: "ana.nova@example.com", papel: "administrador" },
    },
  ]);
});

test("FFN-T10: desativar pede confirmação e dá para reativar", async ({ page }) => {
  const { enviados } = await abrir(page);

  page.once("dialog", (pergunta) => void pergunta.dismiss());
  await page.getByRole("button", { name: "Desativar Ana" }).click();
  expect(enviados).toEqual([]);

  page.once("dialog", (pergunta) => void pergunta.accept());
  await page.getByRole("button", { name: "Desativar Ana" }).click();
  await expect(linha(page, "ana@example.com")).toContainText("desativado");

  await page.getByRole("button", { name: "Reativar Ana" }).click();
  await expect(linha(page, "ana@example.com")).not.toContainText("desativado");
  expect(enviados.map((e) => e.corpo)).toEqual([{ ativo: false }, { ativo: true }]);
});

test("FFN-T10-CA-15: o próprio acesso não tem botões", async ({ page }) => {
  await abrir(page);
  const eu = linha(page, "rui@example.com");

  await expect(eu).toContainText("Você");
  await expect(eu.getByRole("button")).toHaveCount(0);
});

for (const papel of ["adulto", "filho"]) {
  test(`FFN-T10-CA-11: ${papel} não vê nem consulta solicitações de acesso`, async ({ page }) => {
    const { consultasDeSolicitacoes } = await abrir(page, { papel });
    await expect(page.getByRole("heading", { level: 2, name: "Este aparelho" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Solicitações de acesso" })).toHaveCount(0);
    expect(consultasDeSolicitacoes).toEqual([]);
  });
}

test("FFN-T10: adulto não gerencia membros", async ({ page }) => {
  await abrir(page, { papel: "adulto" });

  await expect(page.getByRole("heading", { level: 2, name: "Este aparelho" })).toBeVisible();
  await expect(cadastrar(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Membros" })).toHaveCount(0);
});

test("FFN-T10: sem internet, só leitura", async ({ page, context }) => {
  await abrir(page);
  await expect(linha(page, "ana@example.com")).toBeVisible();

  await context.setOffline(true);

  await expect(page.getByText("Sem internet. Não é possível salvar agora.")).toBeVisible();
  await expect(cadastrar(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Editar Ana" })).toBeDisabled();
});

test("FFN-12: membros cabem em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  await expect(linha(page, "ana@example.com")).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await semViolacoesSerias(page);
});
