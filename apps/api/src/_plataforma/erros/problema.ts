/** Erros no formato RFC 9457 (application/problem+json), sem stack trace (FFN-05, FFN-07). */
import type { CodigoFalha } from "@famfinance/core";

const TITULOS = {
  400: "Requisição inválida",
  401: "Sessão ausente ou inválida",
  403: "Sem permissão",
  404: "Não encontrado",
  409: "Conflito",
  413: "Arquivo grande demais",
  422: "Não permitido pela regra de negócio",
  429: "Muitos pedidos",
  500: "Erro interno",
} as const;

const CODIGOS_PADRAO: Partial<Record<keyof typeof TITULOS, CodigoFalha>> = {
  400: "validacao",
  403: "sem_permissao",
  404: "nao_encontrado",
};

/** `codigo` é uma extensão fixa para a tela escolher a mensagem certa. */
export function problema(status: keyof typeof TITULOS, codigo = CODIGOS_PADRAO[status]): Response {
  return new Response(
    JSON.stringify({ type: "about:blank", title: TITULOS[status], status, codigo }),
    { status, headers: { "content-type": "application/problem+json" } },
  );
}
