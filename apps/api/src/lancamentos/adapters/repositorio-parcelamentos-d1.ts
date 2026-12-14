/** Parcelamento e parcelas em um `batch`: o D1 grava os dois ou nenhum. */
import type { RepositorioParcelamentos } from "../application/portas";
import { paraBusca, type Lancamento } from "../domain/lancamento";

/** As colunas de `lancamentos` com os nomes do domínio. */
export const SELECT_LANCAMENTO = `SELECT id, tipo, estado, conta_id AS contaId,
  categoria_id AS categoriaId, descricao, valor_centavos AS valorCentavos,
  juros_desconto_centavos AS jurosDescontoCentavos, vencimento, pago_em AS pagoEm,
  parcelamento_id AS parcelamentoId, parcela_numero AS parcelaNumero,
  recorrencia_id AS recorrenciaId FROM lancamentos`;

export function criarRepositorioParcelamentos(d1: D1Database): RepositorioParcelamentos {
  return {
    async parcelas(familiaId, parcelamentoId) {
      const { results } = await d1
        .prepare(
          `${SELECT_LANCAMENTO} WHERE familia_id = ? AND parcelamento_id = ?
           ORDER BY parcela_numero`,
        )
        .bind(familiaId, parcelamentoId)
        .all<Lancamento>();
      return results;
    },

    async criar(familiaId, parcelamento, lancamentos, autorId, agora) {
      const [primeira] = lancamentos;
      if (!primeira) return false;
      try {
        await d1.batch([
          d1
            .prepare("INSERT INTO parcelamentos VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(
              parcelamento.id,
              familiaId,
              parcelamento.descricao,
              parcelamento.totalCentavos,
              parcelamento.parcelas,
              parcelamento.primeiroVencimento,
              agora,
            ),
          // Um comando só para todas: o plano gratuito limita as consultas por pedido.
          d1
            .prepare(
              `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id,
                 descricao, descricao_busca, valor_centavos, vencimento, parcelamento_id,
                 parcela_numero, criado_por, criado_em, atualizado_em)
               SELECT json_extract(value, '$.id'), ?1, ?2, 'previsto', ?3, ?4, ?5, ?6,
                 json_extract(value, '$.valorCentavos'), json_extract(value, '$.vencimento'), ?7,
                 json_extract(value, '$.parcelaNumero'), ?8, ?9, ?9
               FROM json_each(?10)`,
            )
            .bind(
              familiaId,
              primeira.tipo,
              primeira.contaId,
              primeira.categoriaId,
              primeira.descricao,
              paraBusca(primeira.descricao),
              parcelamento.id,
              autorId,
              agora,
              JSON.stringify(lancamentos),
            ),
        ]);
        return true;
      } catch (erro) {
        if (String(erro).includes("UNIQUE constraint failed")) return false;
        throw erro;
      }
    },
  };
}
