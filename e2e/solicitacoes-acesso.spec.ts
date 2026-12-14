/** FFN-T10-CA-11 e CA-12 — administrador decide solicitações de acesso (T-002.7). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

interface Pedido {
  id: string;
  email: string;
  nome: string | null;
  status: string;
  criadoEm: string;
  expiraEm: string;
}

const pedido = (id: string, email: string, nome: string | null): Pedido => ({
  id,
  email,
  nome,
  status: "pendente",
  criadoEm: "2026-12-01T10:00:00.000Z",
  expiraEm: "2026-12-31T10:00:00.000Z",
});

interface Opcoes {
  pedidos?: Pedido[];
  /** Resposta das próximas decisões: status e corpo. */
  decisoes?: { status: number; corpo?: unknown; abortar?: boolean }[];
  listaFalha?: boolean;
  /** A lista só carrega na primeira consulta; as seguintes falham com 500. */
  listaFalhaDepois?: boolean;
}

/** API simulada com memória; os contratos dela são testados em apps/api/test. */
async function abrir(
  page: Page,
  { pedidos, decisoes = [], listaFalha, listaFalhaDepois }: Opcoes = {},
) {
  const fila = [
    ...(pedidos ?? [pedido("s1", "ana@exemplo.com", "Ana"), pedido("s2", "bia@exemplo.com", null)]),
  ];
  let consultas = 0;
  const controle = { falhar: listaFalha === true };
  const enviados: { caminho: string; corpo: unknown }[] = [];
  const violacoes: string[] = [];
  page.on("console", (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) violacoes.push(mensagem.text());
  });

  await page.route("**/api/v1/**", (rota) => {
    const requisicao = rota.request();
    const caminho = new URL(requisicao.url()).pathname;
    if (caminho === "/api/v1/eu") {
      return rota.fulfill({
        json: { usuarioId: "u1", familiaId: "f1", papel: "administrador", flags: [] },
      });
    }
    if (caminho === "/api/v1/membros") return rota.fulfill({ json: [] });
    if (caminho === "/api/v1/acesso/solicitacoes") {
      consultas += 1;
      const falha = controle.falhar || (listaFalhaDepois && consultas > 1);
      return falha ? rota.fulfill({ status: 500 }) : rota.fulfill({ json: fila });
    }
    const id = caminho.split("/")[5] ?? "";
    enviados.push({ caminho, corpo: requisicao.postDataJSON() });
    const resposta = decisoes.shift() ?? { status: 200 };
    if (resposta.abortar) return rota.abort();
    if (resposta.status === 200) {
      const i = fila.findIndex((p) => p.id === id);
      if (i >= 0) fila.splice(i, 1);
      return rota.fulfill({ json: pedido(id, "x@exemplo.com", null) });
    }
    if (resposta.status === 409) fila.splice(0, fila.length); // outro administrador decidiu
    return rota.fulfill({
      status: resposta.status,
      contentType: "application/problem+json",
      body: JSON.stringify(resposta.corpo ?? {}),
    });
  });

  await page.goto("/configuracoes");
  return { enviados, violacoes, controle, consultasDaLista: () => consultas };
}

async function semViolacoesSerias(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serias = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serias.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

const secao = (page: Page) => page.getByRole("region", { name: "Solicitações de acesso" });
const botao = (page: Page, nome: string) => secao(page).getByRole("button", { name: nome });

test("FFN-T10-CA-11: lista, conta e autoriza como filho após confirmar", async ({ page }) => {
  const { enviados, violacoes } = await abrir(page);

  await expect(secao(page)).toContainText("2 pendentes");
  await expect(secao(page)).toContainText("ana@exemplo.com");
  await expect(secao(page)).toContainText("Válido até");
  await expect(page.getByRole("button", { name: /^Membros/ })).toContainText("2");
  await semViolacoesSerias(page);

  const alvo = botao(page, "Autorizar como filho: ana@exemplo.com");
  const caixa = await alvo.boundingBox();
  expect(caixa?.height).toBeGreaterThanOrEqual(44);
  await alvo.click();
  await expect(secao(page)).toContainText("Autorizar ana@exemplo.com como filho?");
  expect(enviados).toEqual([]);
  await semViolacoesSerias(page);

  await botao(page, "Confirmar").click();
  await expect(
    page.getByRole("status").filter({ hasText: "autorizada como filho." }),
  ).toBeVisible();
  await expect(secao(page)).toContainText("1 pendente");
  await expect(secao(page).getByRole("listitem")).toHaveCount(1);
  expect(enviados).toEqual([
    {
      caminho: "/api/v1/acesso/solicitacoes/s1/decisao",
      corpo: { decisao: "autorizar", papel: "filho" },
    },
  ]);
  await semViolacoesSerias(page);
  expect(violacoes).toEqual([]);
});

test("FFN-T10-CA-12: rejeita depois de confirmar e cancelar não envia nada", async ({ page }) => {
  const { enviados } = await abrir(page);

  await botao(page, "Rejeitar: bia@exemplo.com").click();
  await expect(secao(page)).toContainText("A pessoa continua sem acesso.");
  await botao(page, "Cancelar").click();
  expect(enviados).toEqual([]);

  await botao(page, "Rejeitar: bia@exemplo.com").click();
  await botao(page, "Confirmar").click();
  await expect(secao(page)).toContainText("rejeitada.");
  expect(enviados).toEqual([
    { caminho: "/api/v1/acesso/solicitacoes/s2/decisao", corpo: { decisao: "rejeitar" } },
  ]);
});

test("FFN-T10: estado vazio", async ({ page }) => {
  await abrir(page, { pedidos: [] });
  await expect(secao(page)).toContainText("Nenhuma solicitação pendente");
  await semViolacoesSerias(page);
});

test("FFN-T10: erro ao carregar oferece nova tentativa", async ({ page }) => {
  await abrir(page, { listaFalha: true });
  await expect(secao(page)).toContainText("Não conseguimos carregar as solicitações.");
  await expect(botao(page, "Tentar de novo")).toBeVisible();
  await semViolacoesSerias(page);
});

test("FFN-T10-CA-11: 409 de solicitação já decidida e de e-mail em uso", async ({ page }) => {
  await abrir(page, {
    decisoes: [{ status: 409, corpo: { codigo: "email_em_uso" } }],
  });
  await botao(page, "Autorizar como adulto: ana@exemplo.com").click();
  await botao(page, "Confirmar").click();
  await expect(page.getByRole("alert")).toContainText(
    "Este e-mail já tem acesso ao FamFinance. Rejeite o pedido ou edite o membro.",
  );
  await semViolacoesSerias(page);
});

test("FFN-T10: 409 comum diz que já foi decidida e atualiza a lista", async ({ page }) => {
  await abrir(page, { decisoes: [{ status: 409 }] });
  await botao(page, "Rejeitar: ana@exemplo.com").click();
  await botao(page, "Confirmar").click();
  await expect(page.getByRole("alert")).toContainText(
    "Esta solicitação já foi decidida ou venceu.",
  );
  await expect(secao(page)).toContainText("Nenhuma solicitação pendente");
});

test("FFN-T10: HTTP 500 numa decisão vira alerta no item e mantém as demais", async ({ page }) => {
  await abrir(page, { decisoes: [{ status: 500 }] });
  await botao(page, "Rejeitar: ana@exemplo.com").click();
  await botao(page, "Confirmar").click();
  await expect(page.getByRole("alert")).toContainText("Erro: Não conseguimos registrar a decisão.");
  await expect(secao(page)).toContainText("bia@exemplo.com");
  await expect(botao(page, "Rejeitar: bia@exemplo.com")).toBeVisible();
});

test("FFN-T10: falha de rede (conexão cortada) diz que está sem conexão", async ({ page }) => {
  await abrir(page, { decisoes: [{ status: 0, abortar: true }] });
  await botao(page, "Rejeitar: ana@exemplo.com").click();
  await botao(page, "Confirmar").click();
  await expect(page.getByRole("alert")).toContainText(
    "Sem conexão. Tente de novo quando a internet voltar.",
  );
});

test("FFN-T10: 403 diz que falta permissão", async ({ page }) => {
  await abrir(page, { decisoes: [{ status: 403 }] });
  await botao(page, "Rejeitar: ana@exemplo.com").click();
  await botao(page, "Confirmar").click();
  await expect(page.getByRole("alert")).toContainText(
    "Você não tem permissão para decidir solicitações.",
  );
});

test("FFN-T10: se a atualização da lista falhar, o item decidido sai e há aviso", async ({
  page,
}) => {
  await abrir(page, { listaFalhaDepois: true });
  await botao(page, "Rejeitar: ana@exemplo.com").click();
  await botao(page, "Confirmar").click();
  await expect(secao(page).getByRole("listitem")).toHaveCount(1);
  await expect(secao(page)).toContainText("Não foi possível atualizar a lista");
  await expect(secao(page)).toContainText("bia@exemplo.com");
});

test("FFN-T10: Tentar de novo volta a carregar e recupera a lista", async ({ page }) => {
  const { controle } = await abrir(page, { listaFalha: true });
  await expect(secao(page)).toContainText("Não conseguimos carregar as solicitações.");
  controle.falhar = false;
  await botao(page, "Tentar de novo").click();
  await expect(secao(page)).toContainText("ana@exemplo.com");
});

test("FFN-T10: ao voltar a ficar online a lista é buscada de novo", async ({ page }) => {
  const { consultasDaLista } = await abrir(page);
  await expect(secao(page)).toContainText("ana@exemplo.com");
  const antes = consultasDaLista();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(consultasDaLista).toBeGreaterThan(antes);
});

test("FFN-T10 (WCAG 2.4.3): foco vai para Confirmar e volta à origem ao cancelar ou Esc", async ({
  page,
}) => {
  await abrir(page);
  const origem = botao(page, "Autorizar como adulto: ana@exemplo.com");
  await origem.focus();
  await page.keyboard.press("Enter");
  await expect(botao(page, "Confirmar")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(origem).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(botao(page, "Confirmar")).toBeFocused();
  await botao(page, "Cancelar").click();
  await expect(origem).toBeFocused();
});

test("FFN-T10 (WCAG 2.4.3): após decidir com sucesso o foco vai para o título da seção", async ({
  page,
}) => {
  await abrir(page);
  await botao(page, "Rejeitar: ana@exemplo.com").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(secao(page).getByRole("heading", { name: "Solicitações de acesso" })).toBeFocused();
});

test("FFN-T10: botão inativo parece inativo", async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    window.dispatchEvent(new Event("offline"));
  });
  const alvo = botao(page, "Rejeitar: ana@exemplo.com");
  await expect(alvo).toHaveAttribute("aria-disabled", "true");
  expect(await alvo.evaluate((el) => getComputedStyle(el).opacity)).toBe("0.5");
  expect(await alvo.evaluate((el) => getComputedStyle(el).cursor)).toBe("not-allowed");
});

test("FFN-T10: contador da aba lê no singular e no plural", async ({ page }) => {
  await abrir(page, { pedidos: [pedido("s1", "ana@exemplo.com", null)] });
  await expect(
    page.getByRole("button", { name: /^Membros \(1 solicitação pendente\)$/ }),
  ).toBeVisible();
});

test("FFN-T10: sem internet os botões ficam inativos e orientam", async ({ page }) => {
  const { enviados } = await abrir(page);
  await expect(secao(page)).toContainText("ana@exemplo.com");

  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    window.dispatchEvent(new Event("offline"));
  });

  await expect(secao(page)).toContainText("Conecte-se para decidir");
  const alvo = botao(page, "Rejeitar: ana@exemplo.com");
  await expect(alvo).toHaveAttribute("aria-disabled", "true");
  await alvo.click({ force: true });
  await expect(secao(page)).not.toContainText("A pessoa continua sem acesso.");
  expect(enviados).toEqual([]);
  await semViolacoesSerias(page);
});

test("FFN-T10: foco visível e layout sem rolagem horizontal em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page);
  const alvo = botao(page, "Autorizar como adulto: ana@exemplo.com");
  await alvo.focus();
  const contorno = await alvo.evaluate((el) => parseFloat(getComputedStyle(el).outlineWidth));
  expect(contorno).toBeGreaterThanOrEqual(2);
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(320);
});

test("FFN-T10: nome com HTML aparece como texto", async ({ page }) => {
  await abrir(page, { pedidos: [pedido("s1", "ana@exemplo.com", "<img src=x onerror=alert(1)>")] });
  await expect(secao(page)).toContainText("<img src=x onerror=alert(1)>");
  await expect(secao(page).locator("img")).toHaveCount(0);
});

test("FFN-T10: tema escuro sem violações sérias", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await abrir(page);
  await expect(secao(page)).toContainText("ana@exemplo.com");
  await semViolacoesSerias(page);
});
