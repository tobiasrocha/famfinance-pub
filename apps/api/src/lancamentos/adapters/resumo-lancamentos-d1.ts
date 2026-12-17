/** Somas e vencimentos usados pelo painel; sempre filtra por `familia_id` (FFN-ADR-007). */
export function criarResumoLancamentos(d1: D1Database) {
  return {
    /** `previsto` conta pelo vencimento; o que foi pago, pela data e pelo valor pagos (D-06). */
    async totaisDoMes(familiaId: string, mes: string) {
      // As datas são texto `YYYY-MM-DD`: o dia 31 serve de teto para qualquer mês.
      const [de, ate] = [`${mes}-01`, `${mes}-31`];
      const { results } = await d1
        .prepare(
          `SELECT 'previsto' AS grupo, tipo, SUM(valor_centavos) AS total
           FROM lancamentos
           WHERE familia_id = ?1 AND estado = 'previsto' AND vencimento BETWEEN ?2 AND ?3
           GROUP BY tipo
           UNION ALL
           SELECT 'pago', tipo, SUM(valor_centavos + juros_desconto_centavos)
           FROM lancamentos
           WHERE familia_id = ?1 AND estado IN ('pago', 'conciliado') AND pago_em BETWEEN ?2 AND ?3
           GROUP BY tipo`,
        )
        .bind(familiaId, de, ate)
        .all<{ grupo: "previsto" | "pago"; tipo: "despesa" | "receita"; total: number }>();
      const totais = {
        previsto: { receitasCentavos: 0, despesasCentavos: 0 },
        pago: { receitasCentavos: 0, despesasCentavos: 0 },
      };
      for (const { grupo, tipo, total } of results) {
        totais[grupo][tipo === "receita" ? "receitasCentavos" : "despesasCentavos"] = total;
      }
      return totais;
    },

    /** Total das despesas pagas entre as duas datas, pela data e pelo valor pagos. */
    async despesasPagas(familiaId: string, de: string, ate: string) {
      const linha = await d1
        .prepare(
          `SELECT COALESCE(SUM(valor_centavos + juros_desconto_centavos), 0) AS total
           FROM lancamentos
           WHERE familia_id = ? AND tipo = 'despesa' AND estado IN ('pago', 'conciliado')
             AND pago_em BETWEEN ? AND ?`,
        )
        .bind(familiaId, de, ate)
        .first<{ total: number }>();
      return linha?.total ?? 0;
    },

    async previstosAte(familiaId: string, data: string) {
      const { results } = await d1
        .prepare(
          `SELECT id, tipo, descricao, valor_centavos AS valorCentavos, vencimento
           FROM lancamentos
           WHERE familia_id = ? AND estado = 'previsto' AND vencimento <= ?
           ORDER BY vencimento, id`,
        )
        .bind(familiaId, data)
        .all<{
          id: string;
          tipo: "despesa" | "receita";
          descricao: string;
          valorCentavos: number;
          vencimento: string;
        }>();
      return results;
    },
  };
}
