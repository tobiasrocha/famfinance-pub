/** Adaptador D1/Drizzle; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { importacoes } from "../../../drizzle/schema";
import type { RepositorioImportacoes } from "../application/portas";
import type { StatusImportacao } from "../domain/importacao";
import type { ErroDeLinha } from "../domain/transacao-extrato";

/** Só `linha` e `motivo` saem; qualquer outro campo do JSON guardado é ignorado. */
function lerErros(json: string | null): ErroDeLinha[] | null {
  if (json === null) return null;
  try {
    const lista: unknown = JSON.parse(json);
    if (!Array.isArray(lista)) return null;
    return lista.flatMap((e: { linha?: unknown; motivo?: unknown }) =>
      typeof e?.linha === "number" && typeof e.motivo === "string"
        ? [{ linha: e.linha, motivo: e.motivo }]
        : [],
    );
  } catch {
    return null;
  }
}

export function criarRepositorioImportacoes(d1: D1Database): RepositorioImportacoes {
  const db = drizzle(d1);
  return {
    async criar(familiaId, nova, agora) {
      await db.insert(importacoes).values({
        id: nova.id,
        familiaId,
        contaId: nova.contaId,
        banco: nova.banco,
        formato: nova.formato,
        arquivoR2Chave: nova.chaveR2,
        hashArquivo: nova.hashArquivo,
        status: nova.status,
        criadaPor: nova.criadaPor,
        criadaEm: agora,
      });
    },

    async contarRecentes(familiaId, desde) {
      const linha = await db
        .select({
          total: sql<number>`count(*)`,
          emAndamento: sql<number>`coalesce(sum(${inArray(importacoes.status, ["recebida", "processando"])}), 0)`,
        })
        .from(importacoes)
        .where(and(eq(importacoes.familiaId, familiaId), gte(importacoes.criadaEm, desde)))
        .get();
      return { emAndamento: Number(linha?.emAndamento ?? 0), ultimas24h: Number(linha?.total ?? 0) };
    },

    async buscar(familiaId, id) {
      const linha = await db
        .select()
        .from(importacoes)
        .where(and(eq(importacoes.familiaId, familiaId), eq(importacoes.id, id)))
        .get();
      if (!linha) return undefined;
      return {
        id: linha.id,
        banco: linha.banco,
        formato: linha.formato,
        status: linha.status as StatusImportacao,
        totalLinhas: linha.totalLinhas,
        novas: linha.novas,
        duplicadas: linha.duplicadas,
        erros: lerErros(linha.errosJson),
        criadaEm: linha.criadaEm,
      };
    },
  };
}
