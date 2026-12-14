/** Saldo calculado: lançamentos pagos, transferências e rendimentos dos ajustes (FFN-04). */
import { criarMovimentoPorConta } from "../../lancamentos/index";
import type { MovimentoPorConta } from "../application/repositorio-contas";

export function criarMovimentos(d1: D1Database): MovimentoPorConta {
  const lancamentos = criarMovimentoPorConta(d1);
  return {
    async somar(familiaId) {
      const [pagos, { results }] = await Promise.all([
        lancamentos.somar(familiaId),
        d1
          .prepare(
            `SELECT conta_id, SUM(valor) AS total FROM (
               SELECT conta_destino_id AS conta_id, valor_centavos AS valor FROM transferencias
               WHERE familia_id = ?1 AND cancelada_em IS NULL
               UNION ALL
               SELECT conta_origem_id, -valor_centavos FROM transferencias
               WHERE familia_id = ?1 AND cancelada_em IS NULL
               UNION ALL
               SELECT conta_id, rendimento_centavos FROM ajustes_saldo
               WHERE familia_id = ?1
             ) GROUP BY conta_id`,
          )
          .bind(familiaId)
          .all<{ conta_id: string; total: number }>(),
      ]);
      const soma = new Map(pagos);
      for (const { conta_id, total } of results) {
        soma.set(conta_id, (soma.get(conta_id) ?? 0) + total);
      }
      return soma;
    },
  };
}
