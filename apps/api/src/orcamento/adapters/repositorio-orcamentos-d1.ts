/** Adaptador D1/Drizzle dos orçamentos; sempre filtra por `familia_id`. */
import { gerarUlid } from "@famfinance/core";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { orcamentos } from "../../../drizzle/schema";
import type { RepositorioOrcamentos } from "../application/repositorio-orcamentos";

export function criarRepositorioOrcamentos(d1: D1Database): RepositorioOrcamentos {
  const db = drizzle(d1);

  return {
    async listar(familiaId, mes) {
      const linhas = await db
        .select({ categoriaId: orcamentos.categoriaId, limiteCentavos: orcamentos.limiteCentavos })
        .from(orcamentos)
        .where(and(eq(orcamentos.familiaId, familiaId), eq(orcamentos.mes, mes)));
      return linhas;
    },

    async definir(familiaId, mes, limites) {
      const comandos = limites.map(({ categoriaId, limiteCentavos }) =>
        limiteCentavos === null
          ? db
              .delete(orcamentos)
              .where(
                and(
                  eq(orcamentos.familiaId, familiaId),
                  eq(orcamentos.categoriaId, categoriaId),
                  eq(orcamentos.mes, mes),
                ),
              )
          : db
              .insert(orcamentos)
              .values({ id: gerarUlid(), familiaId, categoriaId, mes, limiteCentavos })
              .onConflictDoUpdate({
                target: [orcamentos.familiaId, orcamentos.categoriaId, orcamentos.mes],
                set: { limiteCentavos },
              }),
      );
      // d1.batch é uma transação: um item que falha não deixa os outros gravados.
      if (comandos.length > 0) await db.batch(comandos as [(typeof comandos)[0]]);
    },

    async copiar(familiaId, de, para) {
      // Id opaco de 128 bits: o INSERT ... SELECT é um comando só e não gera ULID.
      const resultado = await db.run(sql`
        INSERT INTO orcamentos (id, familia_id, categoria_id, mes, limite_centavos)
        SELECT lower(hex(randomblob(16))), familia_id, categoria_id, ${para}, limite_centavos
        FROM orcamentos WHERE familia_id = ${familiaId} AND mes = ${de}
        ON CONFLICT (familia_id, categoria_id, mes) DO NOTHING`);
      return resultado.meta.changes;
    },
  };
}
