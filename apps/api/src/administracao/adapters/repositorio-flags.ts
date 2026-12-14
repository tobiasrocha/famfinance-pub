/** Adaptador D1/Drizzle das flags; sempre filtra por `familia_id` (FFN-ADR-007). */
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { featureFlags } from "../../../drizzle/schema";
import type { RepositorioFlags } from "../application/repositorio-flags";

export function criarRepositorioFlags(d1: D1Database): RepositorioFlags {
  const db = drizzle(d1);
  return {
    async listar(familiaId) {
      const linhas = await db
        .select({ chave: featureFlags.chave, ligada: featureFlags.ligada })
        .from(featureFlags)
        .where(eq(featureFlags.familiaId, familiaId));
      return linhas.map((linha) => ({ chave: linha.chave, ligada: linha.ligada === 1 }));
    },

    async gravar(familiaId, flag) {
      const valores = { ligada: flag.ligada ? 1 : 0, atualizadaEm: new Date().toISOString() };
      await db
        .insert(featureFlags)
        .values({ familiaId, chave: flag.chave, ...valores })
        .onConflictDoUpdate({
          target: [featureFlags.familiaId, featureFlags.chave],
          set: valores,
        });
    },
  };
}
