/** FFN-T13 — tela "Solicitar acesso / Aguardando autorização" (T-002.5). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// A fila (envio.ts) registra ouvintes de `window` ao ser carregada; aqui só a tela importa.
vi.mock("../src/offline/limpar-aparelho", () => ({ limparAparelho: () => Promise.resolve(true) }));

import {
  CartaoAcesso,
  formatarData,
  type PropsCartao,
} from "../src/rotas/acesso/AguardandoAutorizacao";
import { ATRASO_AVISO_MS, AVISO_SEM_ARMAZENAMENTO, type Limpeza } from "../src/offline/armazenamento";
import {
  MENSAGENS_PEDIDO,
  sairApagando,
  solicitacaoValida,
  solicitarAcesso,
} from "../src/rotas/acesso/pedido-acesso";
import type { SolicitacaoDoEu } from "../src/api";

const AGORA = new Date("2026-12-10T10:00:00.000Z");
const PENDENTE: SolicitacaoDoEu = {
  status: "pendente",
  criadoEm: "2026-12-09T12:00:00.000Z",
  expiraEm: "2026-12-16T12:00:00.000Z",
};
const REJEITADA: SolicitacaoDoEu = { ...PENDENTE, status: "rejeitada" };
const EXPIRADA: SolicitacaoDoEu = {
  status: "expirada",
  criadoEm: "2026-11-20T12:00:00.000Z",
  expiraEm: "2026-11-27T12:00:00.000Z",
};

const base: PropsCartao = {
  solicitacao: undefined,
  agora: AGORA,
  online: true,
  ocupado: false,
  atualizando: false,
  erro: null,
  aviso: "",
  ajudaAberta: false,
  saindo: false,
  aoSair: () => undefined,
  aoSolicitar: () => undefined,
  aoAtualizar: () => undefined,
  aoTentarDeNovo: () => undefined,
  aoAlternarAjuda: () => undefined,
};
const tela = (extra: Partial<PropsCartao> = {}) =>
  renderToStaticMarkup(createElement(CartaoAcesso, { ...base, ...extra }));

describe("CartaoAcesso (estados)", () => {
  it("vazio: sem pedido, explica e oferece Solicitar acesso", () => {
    const html = tela();
    expect(html).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Solicitar acesso<\/h1>/);
    expect(html).toContain("Seu e-mail ainda não tem acesso à família.");
    expect(html).toMatch(/<button[^>]*>Solicitar acesso<\/button>/);
  });

  it("FFN-T13-CA-01: pendente mostra Aguardando autorização, data e validade, sem pedir de novo", () => {
    const html = tela({ solicitacao: PENDENTE });
    expect(html).toMatch(/<h1[^>]*>Aguardando autorização<\/h1>/);
    expect(html).toContain(`Pedido feito em ${formatarData(PENDENTE.criadoEm)}`);
    expect(html).toContain(`Vale até ${formatarData(PENDENTE.expiraEm)}`);
    expect(html).toContain("Atualizar");
    expect(html).not.toMatch(/>Solicitar acesso<\/button>|>Pedir de novo</);
  });

  it("sucesso: a confirmação do envio fica na região aria-live e não promete e-mail", () => {
    const html = tela({ solicitacao: PENDENTE, aviso: MENSAGENS_PEDIDO.enviado });
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(html).toContain(
      "Pedido enviado. O administrador da família vai analisar; volte aqui para ver se foi autorizado.",
    );
    expect(html).not.toMatch(/avisaremos|por e-mail/i);
  });

  it("sem permissão: rejeitado há menos de 24 h mostra quando pode pedir e deixa o botão inativo", () => {
    const html = tela({ solicitacao: REJEITADA });
    expect(html).toContain("Seu pedido não foi autorizado.");
    expect(html).toContain(
      `Você pode pedir de novo a partir de ${formatarData("2026-12-10T12:00:00.000Z")}.`,
    );
    expect(html).not.toContain("Vale até");
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Pedir de novo<\/button>/);
  });

  it("sem permissão: passadas as 24 h, o botão Pedir de novo fica ativo", () => {
    const html = tela({ solicitacao: REJEITADA, agora: new Date("2026-12-10T12:00:01.000Z") });
    expect(html).toContain("Você já pode pedir de novo.");
    expect(html).toMatch(/<button(?![^>]*aria-disabled)[^>]*>Pedir de novo<\/button>/);
  });

  it("FFN-T13-CA-04: pedido expirado mostra que venceu e permite pedir de novo", () => {
    const html = tela({ solicitacao: EXPIRADA });
    expect(html).toContain("Seu pedido venceu.");
    expect(html).toContain(`Pedido feito em ${formatarData(EXPIRADA.criadoEm)}`);
    expect(html).not.toMatch(/Vale até|Valia até/);
    expect(html).toMatch(/<button(?![^>]*aria-disabled)[^>]*>Pedir de novo<\/button>/);
  });

  it("carregando: skeleton no cartão enquanto atualiza", () => {
    const html = tela({ solicitacao: PENDENTE, atualizando: true });
    expect(html).toContain("Carregando…");
    expect(html).not.toContain("Pedido feito em");
  });

  it("atualizando tem prioridade no rótulo, mesmo sem pedido pendente", () => {
    for (const solicitacao of [undefined, PENDENTE, EXPIRADA]) {
      const html = tela({ solicitacao, atualizando: true, ocupado: true });
      expect(html).toMatch(/aria-disabled="true"[^>]*>Atualizando…</);
      expect(html).not.toContain("Enviando…");
    }
  });

  it("sessão vencida: mensagem sem Tentar de novo e com Entrar de novo", () => {
    const html = tela({
      erro: { mensagem: MENSAGENS_PEDIDO.sessao, repetir: false, reentrar: true },
    });
    expect(html).toContain(MENSAGENS_PEDIDO.sessao);
    expect(html).toMatch(/<button[^>]*>Entrar de novo<\/button>/);
    expect(html).not.toContain("Tentar de novo");
  });

  it("erro: mensagem em role=alert com Tentar de novo quando vale repetir", () => {
    const html = tela({ erro: { mensagem: MENSAGENS_PEDIDO.generica, repetir: true } });
    expect(html).toMatch(/role="alert"[^>]*>.*Não conseguimos enviar o pedido agora\./s);
    expect(html).toMatch(/<button[^>]*>Tentar de novo<\/button>/);
  });

  it("FFN-T13-CA-03: erro de limite não oferece Tentar de novo", () => {
    const html = tela({
      solicitacao: REJEITADA,
      erro: { mensagem: "Só é possível pedir de novo 24 horas depois.", repetir: false },
    });
    expect(html).toContain("Só é possível pedir de novo 24 horas depois.");
    expect(html).not.toContain("Tentar de novo");
  });

  it("offline: a região role=status existe sempre e recebe o aviso ao cair a rede", () => {
    const regiao = /<div role="status" aria-live="polite">(.*?)<\/div>/;
    expect(tela().match(regiao)?.[1]).toBe("");
    expect(tela({ online: false }).match(regiao)?.[1]).toContain(
      "Sem internet. Tente de novo quando voltar.",
    );
  });

  it("offline: avisa e deixa os botões inativos por aria-disabled, sem link de saída", () => {
    for (const solicitacao of [undefined, PENDENTE, REJEITADA]) {
      const html = tela({ online: false, solicitacao });
      expect(html).toContain("Sem internet. Tente de novo quando voltar.");
      expect(html).not.toMatch(/<button[^>]*\sdisabled/);
      expect(html).not.toContain("/cdn-cgi/access/logout");
      expect(html.match(/aria-disabled="true"/g)?.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("enviando: botão mostra Enviando e fica inativo", () => {
    const html = tela({ ocupado: true });
    expect(html).toMatch(/aria-disabled="true"[^>]*>Enviando…</);
  });

  it("FFN-T13-CA-06: Sair é um botão (apaga o aparelho antes de ir ao Access) e há o botão de ajuda", () => {
    const html = tela();
    expect(html).toMatch(/<button(?![^>]*aria-disabled)[^>]*>Sair<\/button>/);
    expect(html).not.toContain("/cdn-cgi/access/logout");
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-label="Ajuda desta tela"/);
  });

  it("FFN-T13-CA-06: saindo, o botão mostra Saindo e fica inativo", () => {
    expect(tela({ saindo: true })).toMatch(/aria-disabled="true"[^>]*>Saindo…</);
  });

  it("ajuda fica montada e escondida, para o aria-controls sempre existir", () => {
    expect(tela()).toMatch(/<div id="ajuda-acesso" hidden=""/);
    expect(tela({ ajudaAberta: true })).not.toMatch(/id="ajuda-acesso" hidden/);
  });

  it("ajuda aberta explica o fluxo sem prometer aviso por e-mail", () => {
    const html = tela({ ajudaAberta: true });
    expect(html).toMatch(/aria-expanded="true"/);
    expect(html).toContain("7 dias");
    expect(html).not.toMatch(/avisaremos|por e-mail/i);
  });

  it("não exibe e-mail, dados financeiros nem menu do app", () => {
    for (const solicitacao of [undefined, PENDENTE, REJEITADA, EXPIRADA]) {
      const html = tela({ solicitacao });
      expect(html).not.toMatch(/@|R\$|saldo/i);
      expect(html).not.toContain("<nav");
    }
  });
});

describe("datas e validação do /eu", () => {
  it("formata no fuso de Brasília", () => {
    expect(formatarData("2026-12-10T12:00:00.000Z", "America/Sao_Paulo")).toBe("10/12/2026, 09:00");
  });

  it("solicitação inválida no /eu vale como sem pedido", () => {
    expect(solicitacaoValida(PENDENTE)).toEqual(PENDENTE);
    expect(solicitacaoValida({ ...PENDENTE, status: "aprovada" })).toBeUndefined();
    expect(solicitacaoValida({ ...PENDENTE, criadoEm: "ontem" })).toBeUndefined();
    expect(solicitacaoValida({ ...PENDENTE, expiraEm: "2026-13-45T99:99" })).toBeUndefined();
    expect(solicitacaoValida({ ...PENDENTE, expiraEm: 1 })).toBeUndefined();
    expect(solicitacaoValida(null)).toBeUndefined();
  });
});

describe("solicitarAcesso (POST /api/v1/acesso/solicitacoes)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const resposta = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { "content-type": "application/problem+json" },
    });
  const com = (r: Response | Error) =>
    vi.stubGlobal(
      "fetch",
      vi.fn((..._args: unknown[]) => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r))),
    );

  it("FFN-T13-CA-01: envia corpo vazio em JSON e devolve o pedido pendente", async () => {
    const chamada = vi.fn((..._args: unknown[]) =>
      Promise.resolve(Response.json(PENDENTE, { status: 201 })),
    );
    vi.stubGlobal("fetch", chamada);
    expect(await solicitarAcesso(undefined, AGORA)).toEqual({ ok: true, solicitacao: PENDENTE });
    const [url, init] = chamada.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/acesso/solicitacoes");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(init.body).toBe("{}");
  });

  it("201 fora do formato pede nova consulta do status", async () => {
    com(Response.json({ x: 1 }, { status: 201 }));
    expect(await solicitarAcesso(undefined, AGORA)).toEqual({
      ok: false,
      motivo: "consultar",
      aviso: MENSAGENS_PEDIDO.enviado,
    });
  });

  it("FFN-T13-CA-03: 409 pedido_pendente não cria outro e manda consultar o status", async () => {
    com(resposta(409, { codigo: "pedido_pendente" }));
    expect(await solicitarAcesso(undefined, AGORA)).toEqual({
      ok: false,
      motivo: "consultar",
      aviso: MENSAGENS_PEDIDO.jaPendente,
    });
  });

  it("FFN-T13-CA-03: 429 com pedido nas últimas 24 h explica a espera", async () => {
    com(resposta(429, { codigo: "limite" }));
    const r = await solicitarAcesso(REJEITADA, AGORA);
    expect(r).toEqual({
      ok: false,
      motivo: "erro",
      erro: {
        mensagem: MENSAGENS_PEDIDO.espera24h(formatarData("2026-12-10T12:00:00.000Z")),
        repetir: false,
      },
    });
    expect(MENSAGENS_PEDIDO.espera24h("x")).toContain("24 horas depois do último pedido");
  });

  it("FFN-T13-CA-03: 429 sem pedido recente é o limite de pendentes da família", async () => {
    com(resposta(429, { codigo: "limite" }));
    expect(await solicitarAcesso(EXPIRADA, AGORA)).toEqual({
      ok: false,
      motivo: "erro",
      erro: { mensagem: MENSAGENS_PEDIDO.limiteFamilia, repetir: false },
    });
  });

  it("403 (já é membro) manda consultar de novo", async () => {
    com(resposta(403, { codigo: "sem_permissao" }));
    expect(await solicitarAcesso(undefined, AGORA)).toEqual({ ok: false, motivo: "consultar" });
  });

  it("422, 400, 500, sessão vencida e rede viram mensagens em português", async () => {
    const casos: [Response | Error, string, boolean][] = [
      [resposta(422, { codigo: "regra" }), MENSAGENS_PEDIDO.semFamilia, false],
      [resposta(400, { codigo: "validacao" }), MENSAGENS_PEDIDO.generica, true],
      [resposta(500, {}), MENSAGENS_PEDIDO.generica, true],
      [new TypeError("rede"), MENSAGENS_PEDIDO.rede, true],
    ];
    for (const [r, mensagem, repetir] of casos) {
      com(r);
      expect(await solicitarAcesso(undefined, AGORA)).toEqual({
        ok: false,
        motivo: "erro",
        erro: { mensagem, repetir },
      });
    }
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve({ type: "opaqueredirect", ok: false, status: 0 } as Response)),
    );
    expect(await solicitarAcesso(undefined, AGORA)).toEqual({
      ok: false,
      motivo: "erro",
      erro: { mensagem: MENSAGENS_PEDIDO.sessao, repetir: false, reentrar: true },
    });
  });
});

describe("sairApagando", () => {
  it("FFN-T13-CA-06: apaga o aparelho antes de encerrar a sessão do Access", async () => {
    const ordem: string[] = [];
    const limpar = () => {
      ordem.push("limpou");
      return Promise.resolve("apagado" as Limpeza);
    };

    const erro = await sairApagando(limpar, () => ordem.push("encerrou"), vi.fn());

    expect(erro).toBeNull();
    expect(ordem).toEqual(["limpou", "encerrou"]);
  });

  it("FFN-T13-CA-06: se a limpeza falhar, informa o erro e não encerra a sessão", async () => {
    const encerrar = vi.fn();

    const erro = await sairApagando(() => Promise.resolve("falhou" as Limpeza), encerrar, vi.fn());

    expect(erro).toEqual({ mensagem: MENSAGENS_PEDIDO.limpeza, repetir: false });
    expect(encerrar).not.toHaveBeenCalled();
  });

  it("FFN-T13-CA-06: banco que não abre: avisa e só encerra a sessão depois do prazo do aviso", async () => {
    vi.useFakeTimers();
    const avisar = vi.fn();
    const encerrar = vi.fn();

    const saida = sairApagando(() => Promise.resolve("indisponivel" as Limpeza), encerrar, avisar);
    await vi.advanceTimersByTimeAsync(ATRASO_AVISO_MS - 1);
    expect(avisar).toHaveBeenCalledWith(AVISO_SEM_ARMAZENAMENTO);
    expect(encerrar).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(await saida).toBeNull();
    expect(encerrar).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
