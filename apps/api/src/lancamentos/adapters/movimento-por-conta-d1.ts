/** Quanto os lançamentos pagos somaram ou tiraram de cada conta (FFN-04: saldo sem coluna). */
export function criarMovimentoPorConta(d1: D1Database) {
  return {
    async somar(familiaId: string): Promise<ReadonlyMap<string, number>> {
      const { results } = await d1
        .prepare(
          `SELECT conta_id, SUM(
             (valor_centavos + juros_desconto_centavos) * CASE tipo WHEN 'receita' THEN 1 ELSE -1 END
           ) AS total
           FROM lancamentos
           WHERE familia_id = ? AND estado IN ('pago', 'conciliado')
           GROUP BY conta_id`,
        )
        .bind(familiaId)
        .all<{ conta_id: string; total: number }>();
      return new Map(results.map((linha) => [linha.conta_id, linha.total]));
    },
  };
}
