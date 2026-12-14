/** FFN-T10-CA-10 — tela "Entre com Google" para o administrador recusado (T-004.6). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EntreComGoogle } from "../src/rotas/acesso/EntreComGoogle";

const tela = (online = true) => renderToStaticMarkup(createElement(EntreComGoogle, { online }));

describe("EntreComGoogle", () => {
  it("FFN-T10-CA-10: mostra a orientação e o botão para sair do Access", () => {
    const html = tela();
    expect(html).toContain(
      "Administradores entram pelo Google, com verificação em duas etapas. Saia e entre de novo escolhendo Google.",
    );
    expect(html).toMatch(
      /<a [^>]*href="\/cdn-cgi\/access\/logout"[^>]*>Sair e entrar com Google<\/a>/,
    );
    expect(html).not.toContain("Sem internet");
  });

  it("não exibe e-mail nem dados financeiros", () => {
    expect(tela()).not.toMatch(/@|R\$|saldo/i);
  });

  it("offline: avisa e não oferece a navegação", () => {
    const html = tela(false);
    expect(html).toContain("Sem internet");
    expect(html).not.toContain("/cdn-cgi/access/logout");
    expect(html).toContain('aria-disabled="true"');
  });
});
