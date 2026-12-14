/** Quanto cada categoria gastou no mês, para o orçamento; sempre filtra por `familia_id`. */
export function criarConsumoPorCategoria(d1: D1Database) {
  return {
    /** Só despesas pagas ou conciliadas, pela data do pagamento, com juros e desconto (D-06). */
    async doMes(familiaId: string, mes: string): Promise<ReadonlyMap<string, number>> {
      // As datas são texto `YYYY-MM-DD`: o dia 31 serve de teto para qualquer mês.
      const { results } = await d1
        .prepare(
          `SELECT categoria_id, SUM(valor_centavos + juros_desconto_centavos) AS total
           FROM lancamentos
           WHERE familia_id = ? AND tipo = 'despesa' AND estado IN ('pago', 'conciliado')
             AND categoria_id IS NOT NULL AND pago_em BETWEEN ? AND ?
           GROUP BY categoria_id`,
        )
        .bind(familiaId, `${mes}-01`, `${mes}-31`)
        .all<{ categoria_id: string; total: number }>();
      return new Map(results.map((linha) => [linha.categoria_id, linha.total]));
    },
  };
}
