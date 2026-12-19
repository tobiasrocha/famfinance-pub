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
  };
}
