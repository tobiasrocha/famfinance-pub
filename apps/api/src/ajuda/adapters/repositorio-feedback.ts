/** Adaptador D1/Drizzle do feedback da ajuda (FFN-ADR-007). */
import { drizzle } from "drizzle-orm/d1";

import { feedbackAjuda } from "../../../drizzle/schema";
import { gerarUlid } from "@famfinance/core";
import type { RepositorioFeedback } from "../application/portas";

export function criarRepositorioFeedback(d1: D1Database): RepositorioFeedback {
  const db = drizzle(d1);
  return {
    async registrar(familiaId, { slug, papel, ajudou, comentario }) {
      await db.insert(feedbackAjuda).values({
        id: gerarUlid(),
        familiaId,
        artigoSlug: slug,
        papel,
        ajudou: ajudou ? 1 : 0,
        comentario,
        em: new Date().toISOString(),
      });
    },
  };
}
