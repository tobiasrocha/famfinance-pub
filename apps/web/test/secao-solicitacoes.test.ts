/** FFN-T10-CA-11 e CA-12 — administrador decide solicitações de acesso (T-002.7). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ContadorPendentes,
  ListaSolicitacoes,
  pendentesPorExtenso,
  type PropsLista,
} from "../src/rotas/configuracoes/SecaoSolicitacoes";
import {
  decidirSolicitacao,
  listarPendentes,
  type Solicitacao,
} from "../src/rotas/configuracoes/solicitacoes";

const ANA: Solicitacao = {
  id: "s1",
  email: "ana@exemplo.com",
  nome: "Ana <b>Souza</b>",
  status: "pendente",
  criadoEm: "2026-12-01T10:00:00.000Z",
  expiraEm: "2026-12-31T10:00:00.000Z",
};
const SEM_NOME: Solicitacao = { ...ANA, id: "s2", email: "bia@exemplo.com", nome: null };

const base: PropsLista = {
  estado: "ok",
  pendentes: [ANA, SEM_NOME],
  online: true,
  confirmando: null,
  ocupado: false,
  erros: {},
  resultado: "",
  aoPedir: () => undefined,
  aoConfirmar: () => undefined,
  aoCancelar: () => undefined,
  aoRecarregar: () => undefined,
};
const tela = (extra: Partial<PropsLista> = {}) =>
  renderToStaticMarkup(createElement(ListaSolicitacoes, { ...base, ...extra }));

describe("ListaSolicitacoes", () => {
  it("FFN-T10-CA-11: mostra contador, e-mail, nome, data e validade com as três ações", () => {
    const html = tela();
    expect(html).toContain("Solicitações de acesso");
    expect(html).toMatch(/2 pendentes/);
    expect(html).toContain("ana@exemplo.com");
    expect(html).toContain("bia@exemplo.com");
    expect(html).toContain("Pedido em");
    expect(html).toContain("Válido até");
    expect(html).toContain("Autorizar como adulto");
    expect(html).toContain("Autorizar como filho");
    expect(html).toContain("Rejeitar");
  });

  it("renderiza e-mail e nome como texto, sem HTML", () => {
    const html = tela();
    expect(html).toContain("Ana &lt;b&gt;Souza&lt;/b&gt;");
    expect(html).not.toContain("<b>Souza");
  });

  it("FFN-T10-CA-11: pede confirmação clara antes de autorizar", () => {
    const html = tela({ confirmando: { id: "s1", acao: "filho" } });
    expect(html).toContain("Autorizar ana@exemplo.com como filho?");
    expect(html).toContain("Confirmar");
    expect(html).toContain("Cancelar");
  });

  it("FFN-T10-CA-12: pede confirmação clara antes de rejeitar", () => {
    const html = tela({ confirmando: { id: "s1", acao: "rejeitar" } });
    expect(html).toContain("Rejeitar a solicitação de ana@exemplo.com?");
    expect(html).toContain("A pessoa continua sem acesso.");
  });

  it("estado vazio", () => {
    expect(tela({ pendentes: [] })).toContain("Nenhuma solicitação pendente");
  });

  it("estado carregando e erro com nova tentativa", () => {
    expect(tela({ estado: "carregando", pendentes: [] })).toContain("Carregando");
    const erro = tela({ estado: "erro", pendentes: [] });
    expect(erro).toContain("Não conseguimos carregar as solicitações.");
    expect(erro).toContain("Tentar de novo");
  });

  it("offline: orienta e deixa os botões inativos por aria-disabled", () => {
    const html = tela({ online: false });
    expect(html).toContain("Sem internet");
    expect(html).toContain("Conecte-se para decidir");
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/<button[^>]*\sdisabled/);
  });

  it("sucesso: resultado na região aria-live", () => {
    const html = tela({ resultado: "ana@exemplo.com autorizada como filho." });
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(html).toContain("ana@exemplo.com autorizada como filho.");
  });

  it("parcial: erro de uma solicitação não esconde as outras", () => {
    const html = tela({ erros: { s1: "Esta solicitação já foi decidida ou venceu." } });
    expect(html).toContain("Esta solicitação já foi decidida ou venceu.");
    expect(html).toContain("bia@exemplo.com");
  });
});

describe("ListaSolicitacoes (acessibilidade e estados extras)", () => {
  it("erro inline do item é anunciado como alerta", () => {
    const html = tela({ erros: { s1: "Não conseguimos registrar a decisão. Tente de novo." } });
    expect(html).toMatch(
      /<p [^>]*role="alert"[^>]*>Erro: Não conseguimos registrar a decisão\. Tente de novo\./,
    );
  });

  it("ocupado: Confirmar mostra Enviando e fica inativo", () => {
    const html = tela({ confirmando: { id: "s1", acao: "adulto" }, ocupado: true });
    expect(html).toMatch(/aria-disabled="true"[^>]*>Enviando…</);
    expect(html).not.toContain(">Confirmar<");
  });

  it("erro de solicitação que saiu da lista aparece em alerta próprio", () => {
    const html = tela({
      pendentes: [SEM_NOME],
      erros: { s1: "Esta solicitação já foi decidida ou venceu." },
    });
    expect(html).toMatch(/role="alert"[^>]*>(<p[^>]*>)?Erro: Esta solicitação já foi decidida/);
    expect(html).toContain("bia@exemplo.com");
  });

  it("botões têm nome acessível por pessoa", () => {
    const html = tela();
    expect(html).toContain('aria-label="Autorizar como adulto: ana@exemplo.com"');
    expect(html).toContain('aria-label="Rejeitar: bia@exemplo.com"');
  });

  it("falha ao atualizar a lista avisa sem esconder os itens", () => {
    const html = tela({ falhaAtualizar: true });
    expect(html).toContain("Não foi possível atualizar a lista");
    expect(html).toContain("ana@exemplo.com");
  });

  it("texto do contador para leitor de tela concorda em número", () => {
    expect(pendentesPorExtenso(1)).toBe("1 solicitação pendente");
    expect(pendentesPorExtenso(3)).toBe("3 solicitações pendentes");
  });

  it("contador da aba: número visual oculto e texto falado sem vírgula solta", () => {
    const html = renderToStaticMarkup(createElement(ContadorPendentes, { n: 2 }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("(2 solicitações pendentes)");
    expect(html).not.toContain(", 2");
    expect(renderToStaticMarkup(createElement(ContadorPendentes, { n: 1 }))).toContain(
      "(1 solicitação pendente)",
    );
  });
});

describe("solicitacoes (API)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const resposta = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { "content-type": "application/json" },
    });

  it("lista só os pendentes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(resposta(200, [ANA, { ...SEM_NOME, status: "autorizada" }]))),
    );
    expect(await listarPendentes()).toEqual({ ok: true, pendentes: [ANA] });
  });

  it("resposta fora do formato vira falha", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(resposta(200, { x: 1 }))),
    );
    expect((await listarPendentes()).ok).toBe(false);
  });

  it("FFN-T10-CA-11: autoriza enviando o papel escolhido", async () => {
    const chamada = vi.fn((..._args: unknown[]) => Promise.resolve(resposta(200, ANA)));
    vi.stubGlobal("fetch", chamada);
    expect(await decidirSolicitacao("s1", { decisao: "autorizar", papel: "filho" })).toEqual({
      ok: true,
    });
    const [url, init] = chamada.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/acesso/solicitacoes/s1/decisao");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ decisao: "autorizar", papel: "filho" });
  });

  it("FFN-T10-CA-12: rejeita sem papel", async () => {
    const chamada = vi.fn((..._args: unknown[]) => Promise.resolve(resposta(200, ANA)));
    vi.stubGlobal("fetch", chamada);
    await decidirSolicitacao("s1", { decisao: "rejeitar" });
    const init = chamada.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ decisao: "rejeitar" });
  });

  it("traduz 409, 404 e rede para mensagens em português", async () => {
    const decidir = () => decidirSolicitacao("s1", { decisao: "rejeitar" });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(resposta(409, { codigo: "email_em_uso" }))),
    );
    expect(await decidir()).toEqual({
      ok: false,
      mensagem: "Este e-mail já tem acesso ao FamFinance. Rejeite o pedido ou edite o membro.",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(resposta(409, {}))),
    );
    expect(await decidir()).toMatchObject({
      ok: false,
      mensagem: "Esta solicitação já foi decidida ou venceu.",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(resposta(404, {}))),
    );
    expect(await decidir()).toMatchObject({ ok: false, mensagem: "Solicitação não encontrada." });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("rede"))),
    );
    expect(await decidir()).toMatchObject({
      ok: false,
      mensagem: "Sem conexão. Tente de novo quando a internet voltar.",
    });
  });

  it("usa redirect manual e trata sessão vencida (opaqueredirect)", async () => {
    const chamada = vi.fn((..._args: unknown[]) =>
      Promise.resolve({ type: "opaqueredirect", ok: false, status: 0 } as unknown as Response),
    );
    vi.stubGlobal("fetch", chamada);
    expect(await decidirSolicitacao("s1", { decisao: "rejeitar" })).toEqual({
      ok: false,
      mensagem: "Sua sessão expirou. Recarregue a página e entre de novo.",
    });
    expect((chamada.mock.calls[0]?.[1] as RequestInit).redirect).toBe("manual");
  });

  it("traduz 403, 400, 422 e 500", async () => {
    const decidir = () => decidirSolicitacao("s1", { decisao: "rejeitar" });
    const com = (status: number) =>
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve(resposta(status, {}))),
      );
    com(403);
    expect(await decidir()).toMatchObject({
      mensagem: "Você não tem permissão para decidir solicitações.",
    });
    for (const status of [400, 422]) {
      com(status);
      expect(await decidir()).toMatchObject({
        mensagem: "Os dados da decisão são inválidos. Recarregue a página e tente de novo.",
      });
    }
    com(500);
    expect(await decidir()).toMatchObject({
      mensagem: "Não conseguimos registrar a decisão. Tente de novo.",
    });
  });
});
