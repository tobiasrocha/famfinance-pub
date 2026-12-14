/** FFN-RF-034 — regras do pedido de acesso (FFN-T13). */
const HORA_MS = 60 * 60 * 1000;

export const MAXIMO_PENDENTES = 10;
/** Um pedido por e-mail a cada 24 horas, qualquer que seja o resultado. */
export const INTERVALO_ENTRE_PEDIDOS_MS = 24 * HORA_MS;
const VALIDADE_MS = 7 * 24 * HORA_MS;

export interface PedidoPendente {
  status: "pendente";
  criadoEm: string;
  expiraEm: string;
}

export type StatusSolicitacao = "pendente" | "aprovada" | "rejeitada" | "expirada";

export interface Solicitacao {
  id: string;
  email: string;
  nome: string | null;
  status: StatusSolicitacao;
  criadoEm: string;
  expiraEm: string;
}

/** O que a pessoa sem cadastro vê do próprio pedido: sem e-mail, nome nem papel. */
export interface PedidoDoEu {
  status: Exclude<StatusSolicitacao, "aprovada">;
  criadoEm: string;
  expiraEm: string;
}

/** Só decide o pedido que está pendente e ainda não venceu. */
export function podeDecidir(solicitacao: Solicitacao, agora: Date): boolean {
  return solicitacao.status === "pendente" && solicitacao.expiraEm > agora.toISOString();
}

export function novoPedido(agora: Date): PedidoPendente {
  return {
    status: "pendente",
    criadoEm: agora.toISOString(),
    expiraEm: new Date(agora.getTime() + VALIDADE_MS).toISOString(),
  };
}
