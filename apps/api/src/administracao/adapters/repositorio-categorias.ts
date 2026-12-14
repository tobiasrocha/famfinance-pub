/** Adaptador D1 das categorias; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { categorias } from "../../../drizzle/schema";
import type { RepositorioCategorias } from "../application/repositorio-categorias";
import type { TipoCategoria } from "../domain/categoria";

export function criarRepositorioCategorias(d1: D1Database): RepositorioCategorias {
  const db = drizzle(d1);

  return {
    async listar(familiaId) {
      const linhas = await db.select().from(categorias).where(eq(categorias.familiaId, familiaId));
      return linhas.map((linha) => ({
        id: linha.id,
        nome: linha.nome,
        tipo: linha.tipo as TipoCategoria,
        paiId: linha.paiId,
        arquivadaEm: linha.arquivadoEm,
      }));
    },

    async criar(familiaId, { arquivadaEm, ...categoria }) {
      const resultado = await db
        .insert(categorias)
        .values({ ...categoria, familiaId, arquivadoEm: arquivadaEm })
        .onConflictDoNothing();
      return resultado.meta.changes > 0;
    },

    async alterar(familiaId, { id, nome, arquivadaEm }) {
      const daFamilia = eq(categorias.familiaId, familiaId);
      const propria = db
        .update(categorias)
        .set({ nome, arquivadoEm: arquivadaEm })
        .where(and(daFamilia, eq(categorias.id, id)));
      if (arquivadaEm === null) {
        await propria;
        return;
      }
      await db.batch([
        propria,
        db
          .update(categorias)
          .set({ arquivadoEm: arquivadaEm })
          .where(and(daFamilia, eq(categorias.paiId, id), isNull(categorias.arquivadoEm))),
      ]);
    },

    async criarSeVazia(familiaId, lista) {
      // Uma instrução só (atômica) e dois parâmetros: o D1 limita a quantidade deles.
      await d1
        .prepare(
          `INSERT INTO categorias (id, familia_id, nome, pai_id, tipo)
           SELECT value ->> 'id', ?1, value ->> 'nome', value ->> 'paiId', value ->> 'tipo'
           FROM json_each(?2)
           WHERE NOT EXISTS (SELECT 1 FROM categorias WHERE familia_id = ?1)`,
        )
        .bind(familiaId, JSON.stringify(lista))
        .run();
    },
  };
}
