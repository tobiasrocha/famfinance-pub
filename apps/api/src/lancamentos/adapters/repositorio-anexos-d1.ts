/** Adaptador D1/Drizzle; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { anexos } from "../../../drizzle/schema";
import type { RepositorioAnexos } from "../application/portas";
import type { Anexo } from "../domain/anexo";

const COLUNAS = {
  id: anexos.id,
  lancamentoId: anexos.lancamentoId,
  tipoMime: anexos.tipoMime,
  tamanhoBytes: anexos.tamanhoBytes,
};

export function criarRepositorioAnexos(d1: D1Database): RepositorioAnexos {
  const db = drizzle(d1);
  const um = (familiaId: string, id: string) =>
    and(eq(anexos.familiaId, familiaId), eq(anexos.id, id));

  return {
    async buscar(familiaId, id) {
      const linha = await db
        .select({ ...COLUNAS, chave: anexos.r2Chave })
        .from(anexos)
        .where(um(familiaId, id))
        .get();
      if (!linha) return undefined;
      const { chave, ...anexo } = linha;
      return { anexo: anexo as Anexo, chave };
    },

    async doLancamentos(familiaId, lancamentoIds) {
      // `json_each`: um parâmetro só, qualquer que seja o tamanho da página.
      const linhas = await db
        .select(COLUNAS)
        .from(anexos)
        .where(
          and(
            eq(anexos.familiaId, familiaId),
            sql`${anexos.lancamentoId} IN (SELECT value FROM json_each(${JSON.stringify(lancamentoIds)}))`,
          ),
        )
        .orderBy(asc(anexos.criadoEm), asc(anexos.id));
      return linhas as Anexo[];
    },

    async criar(familiaId, anexo, chave, agora) {
      const resultado = await db
        .insert(anexos)
        .values({ ...anexo, familiaId, r2Chave: chave, criadoEm: agora })
        .onConflictDoNothing();
      return resultado.meta.changes > 0;
    },

    async excluir(familiaId, id) {
      await db.delete(anexos).where(um(familiaId, id));
    },
  };
}
