/**
 * Adaptador D1 da retenção dos pedidos de acesso. É rotina do Cron, não de uma família:
 * varre todas as famílias de propósito (por isso não filtra por `familia_id`).
 */
import type { RepositorioRetencaoAcesso } from "../application/limpar-solicitacoes-acesso-antigas";

export function criarRepositorioRetencaoAcesso(d1: D1Database): RepositorioRetencaoAcesso {
  return {
    async apagarEncerradasAntesDe(corte) {
      // Marco: decisão; sem decisão (expirada ou pendente vencida), o vencimento. Pendente
      // vigente tem vencimento futuro, então nunca entra.
      const { meta } = await d1
        .prepare("DELETE FROM solicitacoes_acesso WHERE COALESCE(decidido_em, expira_em) < ?1")
        .bind(corte)
        .run();
      return meta.changes;
    },
  };
}
