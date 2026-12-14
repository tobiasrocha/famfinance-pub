/** Adaptador D1/Drizzle dos ajustes de saldo; sempre filtra por `familia_id`. */
import { and, count, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { ajustesSaldo } from "../../../drizzle/schema";
import type { RepositorioAjustes } from "../application/repositorio-ajustes";

export function criarRepositorioAjustes(d1: D1Database): RepositorioAjustes {
  const db = drizzle(d1);
  const daConta = (familiaId: string, contaId: string) =>
    and(eq(ajustesSaldo.familiaId, familiaId), eq(ajustesSaldo.contaId, contaId));

  return {
    async contar(familiaId, contaId) {
      const linha = await db
        .select({ total: count() })
        .from(ajustesSaldo)
        .where(daConta(familiaId, contaId))
        .get();
      return linha?.total ?? 0;
    },

    async buscar(familiaId, id) {
      const linha = await db
        .select()
        .from(ajustesSaldo)
        .where(and(eq(ajustesSaldo.familiaId, familiaId), eq(ajustesSaldo.id, id)))
        .get();
      if (linha === undefined) return undefined;
      return {
        id: linha.id,
        contaId: linha.contaId,
        data: linha.data,
        novoSaldoCentavos: linha.novoSaldoCentavos,
        rendimentoCentavos: linha.rendimentoCentavos,
      };
    },

    async criar(familiaId, ajuste, criadoPor, ajustesLidos) {
      // Um único comando: a contagem e a gravação não se intercalam com outro ajuste.
      const resultado = await db.run(sql`
        INSERT OR IGNORE INTO ajustes_saldo
          (id, familia_id, conta_id, data, novo_saldo_centavos, rendimento_centavos, criado_por)
        SELECT ${ajuste.id}, ${familiaId}, ${ajuste.contaId}, ${ajuste.data},
               ${ajuste.novoSaldoCentavos}, ${ajuste.rendimentoCentavos}, ${criadoPor}
        WHERE (SELECT COUNT(*) FROM ajustes_saldo
               WHERE familia_id = ${familiaId} AND conta_id = ${ajuste.contaId}) = ${ajustesLidos}`);
      return resultado.meta.changes > 0;
    },
  };
}
