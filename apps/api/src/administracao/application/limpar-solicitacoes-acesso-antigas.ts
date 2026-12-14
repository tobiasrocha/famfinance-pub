/** FFN-RF-034 / FFN-LGPD — pedido de acesso (e-mail e nome) não fica para sempre. */
const DIA_MS = 24 * 60 * 60 * 1000;
/** Prazo, depois da decisão ou do vencimento, para apagar o pedido. */
export const RETENCAO_SOLICITACAO_MS = 30 * DIA_MS;

export type Relogio = () => Date;

export interface RepositorioRetencaoAcesso {
  /**
   * Apaga os pedidos cujo marco (decisão, ou vencimento se nunca decidido) é anterior ao
   * corte. Rotina do Cron: varre todas as famílias de propósito, sem filtro por `familia_id`.
   * Devolve quantos apagou.
   */
  apagarEncerradasAntesDe(corte: string): Promise<number>;
}

export function limparSolicitacoesAcessoAntigas(
  repositorio: RepositorioRetencaoAcesso,
  relogio: Relogio,
): Promise<number> {
  const corte = new Date(relogio().getTime() - RETENCAO_SOLICITACAO_MS).toISOString();
  return repositorio.apagarEncerradasAntesDe(corte);
}
