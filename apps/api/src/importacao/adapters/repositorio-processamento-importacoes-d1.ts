/** Adaptador D1 do consumidor da fila; sempre filtra por `familia_id` e `id` (FFN-ADR-007). */
import { gerarUlid } from "@famfinance/core";

import type { RepositorioProcessamentoImportacoes } from "../application/portas";
import type { Formato } from "../domain/transacao-extrato";
import { MAX_ERROS } from "../domain/transacao-extrato";

const TAMANHO_LOTE = 100;

export function criarRepositorioProcessamentoImportacoes(
  d1: D1Database,
): RepositorioProcessamentoImportacoes {
  return {
    async reivindicar(familiaId, id) {
      // "processando" também entra: a nova tentativa da fila retoma uma queda no meio. Duas entregas
      // simultâneas processam as duas de propósito: o ON CONFLICT e a contagem por SELECT tornam isso seguro.
      const linha = await d1
        .prepare(
          `UPDATE importacoes SET status = 'processando'
           WHERE familia_id = ?1 AND id = ?2 AND status IN ('recebida', 'processando')
           RETURNING conta_id, formato, arquivo_r2_chave`,
        )
        .bind(familiaId, id)
        .first<{ conta_id: string; formato: string; arquivo_r2_chave: string | null }>();
      if (!linha) return undefined;
      return {
        contaId: linha.conta_id,
        formato: linha.formato as Formato,
        chaveR2: linha.arquivo_r2_chave ?? "",
      };
    },

    async gravarTransacoes(familiaId, importacaoId, contaId, linhas) {
      // Só grava enquanto a importação está "processando": uma entrega paralela atrasada não recria
      // o parcial que `marcarErro` apagou. O WHERE também evita a ambiguidade de INSERT...SELECT com ON CONFLICT.
      const insere = d1.prepare(
        `INSERT INTO transacoes_importadas
           (id, familia_id, importacao_id, conta_id, data, valor_centavos, descricao, id_banco, chave_duplicidade, status)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'nova'
          WHERE EXISTS (SELECT 1 FROM importacoes WHERE familia_id = ?2 AND id = ?3 AND status = 'processando')
         ON CONFLICT (familia_id, chave_duplicidade) DO NOTHING`,
      );
      for (let i = 0; i < linhas.length; i += TAMANHO_LOTE) {
        await d1.batch(
          linhas
            .slice(i, i + TAMANHO_LOTE)
            .map((t) =>
              insere.bind(gerarUlid(), familiaId, importacaoId, contaId, t.data, t.valorCentavos, t.descricao, t.idBanco, t.chave),
            ),
        );
      }
    },

    async concluir(familiaId, id, total) {
      // Entrega repetida da fila (at-least-once) nunca reabre uma importação já resolvida.
      // Conta o que está gravado, não as linhas afetadas: repetir depois de uma queda dá o mesmo resultado.
      await d1
        .prepare(
          `UPDATE importacoes SET status = 'concluida', total_linhas = ?3,
             novas = (SELECT count(*) FROM transacoes_importadas WHERE familia_id = ?1 AND importacao_id = ?2),
             duplicadas = ?3 - (SELECT count(*) FROM transacoes_importadas WHERE familia_id = ?1 AND importacao_id = ?2)
           WHERE familia_id = ?1 AND id = ?2 AND status = 'processando'`,
        )
        .bind(familiaId, id, total)
        .run();
    },

    async marcarErro(familiaId, id, erros) {
      // Só linha e motivo; o conteúdo da linha nunca é guardado.
      const json = JSON.stringify(erros.slice(0, MAX_ERROS).map(({ linha, motivo }) => ({ linha, motivo })));
      // Um lote é uma transação: o DELETE só vê "erro" se o UPDATE acabou de marcá-lo (importação
      // já concluída não apaga nada) e só toca linhas "nova"; conciliada ou classificada fica.
      await d1.batch([
        d1
          .prepare(
            `UPDATE importacoes SET status = 'erro', erros_json = ?3, total_linhas = NULL, novas = NULL, duplicadas = NULL
             WHERE familia_id = ?1 AND id = ?2 AND status IN ('recebida','processando')`,
          )
          .bind(familiaId, id, json),
        d1
          .prepare(
            `DELETE FROM transacoes_importadas
             WHERE familia_id = ?1 AND importacao_id = ?2 AND status = 'nova'
               AND (SELECT status FROM importacoes WHERE familia_id = ?1 AND id = ?2) = 'erro'`,
          )
          .bind(familiaId, id),
      ]);
    },
  };
}
