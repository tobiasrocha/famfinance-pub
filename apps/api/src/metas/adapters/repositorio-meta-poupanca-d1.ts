/** Adaptador D1/Drizzle da meta de poupança; `familias.id` é o próprio `familia_id`. */
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { familias } from "../../../drizzle/schema";
import type { RepositorioMetaPoupanca } from "../application/repositorio-meta-poupanca";

export function criarRepositorioMetaPoupanca(d1: D1Database): RepositorioMetaPoupanca {
  const db = drizzle(d1);

  return {
    async ler(familiaId) {
      const familia = await db
        .select({ percentual: familias.metaPoupancaPercentual })
        .from(familias)
        .where(eq(familias.id, familiaId))
        .get();
      return familia?.percentual ?? null;
    },

    async definir(familiaId, percentual) {
      await db
        .update(familias)
        .set({ metaPoupancaPercentual: percentual })
        .where(eq(familias.id, familiaId))
        .run();
    },
  };
}
