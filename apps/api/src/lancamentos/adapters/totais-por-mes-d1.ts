/** Receitas e despesas pagas por mês, em uma consulta; sempre filtra por `familia_id`. */
export function criarTotaisPorMes(d1: D1Database) {
  return {
    /** Mesma conta do painel: `pago` e `conciliado`, pela data do pagamento, com juros e desconto. */
    async pagosPorMes(
      familiaId: string,
      de: string,
      ate: string,
    ): Promise<ReadonlyMap<string, { receitasCentavos: number; despesasCentavos: number }>> {
      // As datas são texto `YYYY-MM-DD`: o dia 31 serve de teto para qualquer mês.
      const { results } = await d1
        .prepare(
          `SELECT substr(pago_em, 1, 7) AS mes, tipo, SUM(valor_centavos + juros_desconto_centavos) AS total
           FROM lancamentos
           WHERE familia_id = ? AND estado IN ('pago', 'conciliado') AND pago_em BETWEEN ? AND ?
           GROUP BY mes, tipo`,
        )
        .bind(familiaId, `${de}-01`, `${ate}-31`)
        .all<{ mes: string; tipo: "receita" | "despesa"; total: number }>();
      const porMes = new Map<string, { receitasCentavos: number; despesasCentavos: number }>();
      for (const { mes, tipo, total } of results) {
        const atual = porMes.get(mes) ?? { receitasCentavos: 0, despesasCentavos: 0 };
        atual[tipo === "receita" ? "receitasCentavos" : "despesasCentavos"] = total;
        porMes.set(mes, atual);
      }
      return porMes;
    },
  };
}
