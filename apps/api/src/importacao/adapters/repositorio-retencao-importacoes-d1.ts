/**
 * Adaptador D1 da retenção do arquivo bruto (FFN-B-067). É rotina do Cron, não de uma família:
 * varre todas as famílias de propósito (por isso a listagem não filtra por `familia_id`).
 */
import type { RepositorioRetencaoImportacoes } from "../application/portas";

export function criarRepositorioRetencaoImportacoes(d1: D1Database): RepositorioRetencaoImportacoes {
  return {
    async listarComArquivoAntesDe(corte, limite) {
      const { results } = await d1
        .prepare(
          `SELECT id, familia_id AS familiaId, arquivo_r2_chave AS chaveR2
             FROM importacoes
            WHERE arquivo_r2_chave IS NOT NULL AND criada_em < ?1
            ORDER BY criada_em, id
            LIMIT ?2`,
        )
        .bind(corte, limite)
        .all<{ id: string; familiaId: string; chaveR2: string }>();
      return results;
    },
    async anularChave(familiaId, id) {
      await d1
        .prepare(
          "UPDATE importacoes SET arquivo_r2_chave = NULL WHERE familia_id = ?1 AND id = ?2 AND arquivo_r2_chave IS NOT NULL",
        )
        .bind(familiaId, id)
        .run();
    },
    async encerrarPresas(corte) {
      // Mesma seleção nos dois comandos, na mesma transação do lote: o DELETE roda antes do UPDATE,
      // que tira as importações do conjunto. Só linhas "nova"; conciliada ou classificada fica.
      // `criada_em` é sempre `toISOString()` (UTC, com Z); por isso a comparação de texto vale.
      const presas = "status IN ('recebida','processando') AND criada_em < ?1";
      const [, atualizadas] = await d1.batch([
        d1
          .prepare(
            `DELETE FROM transacoes_importadas WHERE status = 'nova'
               AND importacao_id IN (SELECT id FROM importacoes WHERE ${presas})`,
          )
          .bind(corte),
        d1
          .prepare(
            `UPDATE importacoes SET status = 'erro', erros_json = '[{"linha":0,"motivo":"Tempo esgotado."}]',
               total_linhas = NULL, novas = NULL, duplicadas = NULL
             WHERE ${presas}`,
          )
          .bind(corte),
      ]);
      return atualizadas?.meta.changes ?? 0;
    },
  };
}
