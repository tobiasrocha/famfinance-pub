/** FFN-T10 (CA-20 a CA-24) — seção "Este aparelho": fluxo de saída e estados da tela. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ATRASO_AVISO_MS, type Limpeza } from "../src/offline/armazenamento";
import {
  CartaoEsteAparelho,
  type PropsCartaoAparelho,
} from "../src/rotas/configuracoes/CartaoEsteAparelho";
import {
  encerrarSessao,
  sairEApagar,
  type Dependencias,
} from "../src/rotas/configuracoes/sair-e-apagar";

function dependencias(extra: Partial<Dependencias> & { naoEnviadas?: number[] } = {}) {
  const { naoEnviadas = [0], ...resto } = extra;
  const contagens = [...naoEnviadas];
  return {
    online: true,
    contarNaoEnviadas: vi.fn(() => contagens.length > 1 ? contagens.shift()! : contagens[0]!),
    enviarFila: vi.fn(() => Promise.resolve()),
    limparAparelho: vi.fn(() => Promise.resolve("apagado" as Limpeza)),
    ...resto,
  } satisfies Dependencias;
}

describe("sairEApagar", () => {
  it("FFN-T10-CA-20: sem pendências, apaga e manda encerrar a sessão", async () => {
    const dep = dependencias();

    expect(await sairEApagar(dep)).toEqual({ tipo: "apagado" });
    expect(dep.enviarFila).not.toHaveBeenCalled();
    expect(dep.limparAparelho).toHaveBeenCalledOnce();
  });

  it("FFN-T10-CA-21: com internet, envia a fila antes e apaga se tudo foi enviado", async () => {
    const dep = dependencias({ naoEnviadas: [2, 0] });

    expect(await sairEApagar(dep)).toEqual({ tipo: "apagado" });
    expect(dep.enviarFila).toHaveBeenCalledOnce();
    expect(dep.limparAparelho).toHaveBeenCalledOnce();
  });

  it("FFN-T10-CA-22: o que não foi enviado para a limpeza e pede a confirmação separada", async () => {
    const dep = dependencias({ naoEnviadas: [3, 2] });

    expect(await sairEApagar(dep)).toEqual({ tipo: "pendencias", n: 2 });
    expect(dep.limparAparelho).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-22: 'Apagar mesmo assim' apaga sem tentar enviar nem contar de novo", async () => {
    const dep = dependencias({ naoEnviadas: [2] });

    expect(await sairEApagar(dep, { mesmoAssim: true })).toEqual({ tipo: "apagado" });
    expect(dep.enviarFila).not.toHaveBeenCalled();
    expect(dep.limparAparelho).toHaveBeenCalledOnce();
  });

  it("FFN-T10-CA-22: sem internet, com pendências, também não apaga a fila sem confirmar", async () => {
    const dep = dependencias({ online: false, naoEnviadas: [2] });

    expect(await sairEApagar(dep)).toEqual({ tipo: "pendencias", n: 2 });
    expect(dep.enviarFila).not.toHaveBeenCalled();
    expect(dep.limparAparelho).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-23: sem internet, apaga e avisa que a sessão segue aberta", async () => {
    const dep = dependencias({ online: false });

    expect(await sairEApagar(dep)).toEqual({ tipo: "apagado-offline" });
  });

  it("FFN-T10-CA-24: se a limpeza falha, devolve erro e não diz que apagou", async () => {
    const dep = dependencias({ limparAparelho: () => Promise.resolve("falhou" as Limpeza) });

    expect(await sairEApagar(dep)).toEqual({ tipo: "erro" });
  });

  it("banco que não abre: não há o que apagar, avisa e deixa sair", async () => {
    const dep = dependencias({
      limparAparelho: () => Promise.resolve("indisponivel" as Limpeza),
    });

    expect(await sairEApagar(dep)).toEqual({ tipo: "indisponivel" });
  });

  it("FFN-T10-CA-24: se a limpeza lançar erro, não fica preso: devolve erro", async () => {
    const dep = dependencias({ limparAparelho: () => Promise.reject(new Error("recusado")) });

    expect(await sairEApagar(dep)).toEqual({ tipo: "erro" });
  });

  it("FFN-T10-CA-24: se o envio da fila lançar erro, devolve erro e não apaga", async () => {
    const dep = dependencias({
      naoEnviadas: [2],
      enviarFila: () => Promise.reject(new Error("rede")),
    });

    expect(await sairEApagar(dep)).toEqual({ tipo: "erro" });
    expect(dep.limparAparelho).not.toHaveBeenCalled();
  });
});

describe("encerrarSessao", () => {
  it("apagado: navega na hora", () => {
    const ir = vi.fn();
    encerrarSessao({ tipo: "apagado" }, true, ir);
    expect(ir).toHaveBeenCalledOnce();
  });

  it("indisponivel online: deixa o aviso visível pelo prazo antes de navegar", () => {
    vi.useFakeTimers();
    const ir = vi.fn();

    encerrarSessao({ tipo: "indisponivel" }, true, ir);
    vi.advanceTimersByTime(ATRASO_AVISO_MS - 1);
    expect(ir).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(ir).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("indisponivel offline e os demais resultados não navegam", () => {
    const ir = vi.fn();
    encerrarSessao({ tipo: "indisponivel" }, false, ir);
    encerrarSessao({ tipo: "erro" }, true, ir);
    encerrarSessao({ tipo: "apagado-offline" }, false, ir);
    expect(ir).not.toHaveBeenCalled();
  });
});

const base: PropsCartaoAparelho = {
  fase: { tipo: "inicial" },
  online: true,
  aoPedir: () => undefined,
  aoConfirmar: () => undefined,
  aoCancelar: () => undefined,
  aoApagarMesmoAssim: () => undefined,
};
const tela = (extra: Partial<PropsCartaoAparelho> = {}) =>
  renderToStaticMarkup(createElement(CartaoEsteAparelho, { ...base, ...extra }));

describe("CartaoEsteAparelho (estados)", () => {
  it("inicial: título focável e o botão de sair e apagar", () => {
    const html = tela();
    expect(html).toMatch(/<h2[^>]*tabindex="-1"[^>]*>Este aparelho<\/h2>/);
    expect(html).toMatch(/<button[^>]*>Sair e apagar dados deste aparelho<\/button>/);
  });

  it("confirmando: pede confirmação com Cancelar", () => {
    const html = tela({ fase: { tipo: "confirmando" } });
    expect(html).toContain("Apagar os dados deste aparelho?");
    expect(html).toMatch(/>Apagar e sair<\/button>/);
    expect(html).toMatch(/>Cancelar<\/button>/);
  });

  it("FFN-T10-CA-21: enviando mostra o carregando e sem botões de ação", () => {
    const html = tela({ fase: { tipo: "enviando" } });
    expect(html).toContain("Carregando…");
    expect(html).not.toMatch(/>Apagar e sair<\/button>/);
  });

  it("FFN-T10-CA-22: pendências mostram N, Cancelar e Apagar mesmo assim", () => {
    const html = tela({ fase: { tipo: "pendencias", n: 3 } });
    expect(html).toContain("3 despesas ainda não foram enviadas");
    expect(html).toMatch(/>Cancelar<\/button>/);
    expect(html).toMatch(/>Apagar mesmo assim<\/button>/);
  });

  it("FFN-T10-CA-22: uma pendência usa o singular", () => {
    expect(tela({ fase: { tipo: "pendencias", n: 1 } })).toContain(
      "1 despesa ainda não foi enviada",
    );
  });

  it("FFN-T10-CA-23: offline apagado avisa em aria-live como encerrar depois", () => {
    const html = tela({ fase: { tipo: "apagado-offline" }, online: false });
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(html).toContain(
      "Dados apagados. Ao voltar a ter internet, toque em Sair de novo para encerrar a sessão.",
    );
  });

  it("FFN-T10-CA-24: erro mostra o alerta e não diz que apagou", () => {
    const html = tela({ fase: { tipo: "erro" } });
    expect(html).toMatch(/role="alert"/);
    expect(html).toContain("Erro: não foi possível apagar os dados deste aparelho.");
    expect(html).not.toContain("Dados apagados");
  });

  it("banco que não abre: mostra o aviso em aria-live, sem dizer que apagou", () => {
    const html = tela({ fase: { tipo: "indisponivel" } });
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(html).toContain(
      "Não foi possível acessar o armazenamento deste aparelho. Se você usa o app em modo restrito, não há dados guardados; se não, as cópias offline ficam bloqueadas até a próxima limpeza.",
    );
    expect(html).not.toContain("Nada guardado");
    expect(html).not.toContain("Dados apagados");
  });

  it("offline: avisa que está sem internet, sem desabilitar a limpeza", () => {
    const html = tela({ online: false });
    expect(html).toContain("Sem internet");
    expect(html).not.toMatch(/aria-disabled/);
  });
});
