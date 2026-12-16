/** Adaptador D1/Drizzle das metas; sempre filtra por `familia_id`. */
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { metas } from "../../../drizzle/schema";
import type { RepositorioMetas } from "../application/repositorio-metas";

export function criarRepositorioMetas(d1: D1Database): RepositorioMetas {
  const db = drizzle(d1);

  return {
    async listar(familiaId, arquivadas) {
      return db
        .select({
          id: metas.id,
          nome: metas.nome,
          contaReservaId: metas.contaReservaId,
          valorAlvoCentavos: metas.valorAlvoCentavos,
          prazo: metas.prazo,
          criadaEm: metas.criadaEm,
          visivelFilhos: metas.visivelFilhos,
          arquivadaEm: metas.arquivadaEm,
        })
        .from(metas)
        .where(
          and(
            eq(metas.familiaId, familiaId),
            arquivadas ? isNotNull(metas.arquivadaEm) : isNull(metas.arquivadaEm),
          ),
        )
        .orderBy(sql`${metas.prazo} IS NULL`, asc(metas.prazo), asc(metas.criadaEm), asc(metas.id));
    },

    async buscar(familiaId, id) {
      return db
        .select({
          id: metas.id,
          nome: metas.nome,
          contaReservaId: metas.contaReservaId,
          valorAlvoCentavos: metas.valorAlvoCentavos,
          prazo: metas.prazo,
          criadaEm: metas.criadaEm,
          visivelFilhos: metas.visivelFilhos,
          arquivadaEm: metas.arquivadaEm,
        })
        .from(metas)
        .where(and(eq(metas.familiaId, familiaId), eq(metas.id, id)))
        .get();
    },

    async criar(familiaId, meta) {
      const resultado = await db
        .insert(metas)
        .values({ ...meta, familiaId })
        .onConflictDoNothing({ target: metas.id })
        .run();
      return resultado.meta.changes === 1;
    },

    async atualizar(familiaId, id, campos) {
      const resultado = await db
        .update(metas)
        .set(campos)
        .where(and(eq(metas.familiaId, familiaId), eq(metas.id, id)))
        .run();
      return resultado.meta.changes === 1;
    },
  };
}
