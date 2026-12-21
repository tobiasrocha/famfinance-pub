/** Adaptador D1/Drizzle; sempre filtra por `familia_id` (FFN-ADR-007). */
import { FalhaDeRegra } from "@famfinance/core";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { importacoes } from "../../../drizzle/schema";
import type { RepositorioImportacoes } from "../application/portas";
import type { StatusImportacao } from "../domain/importacao";
import { JANELA_MS, LIMITE_EM_ANDAMENTO, LIMITE_POR_24H } from "../domain/limite";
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
      const desde = new Date(new Date(agora).getTime() - JANELA_MS).toISOString();
      // O D1 tem um só escritor: o INSERT condicional confere o limite e grava sem brecha entre os dois.
      const resultado = await d1
        .prepare(
          `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, criada_por, criada_em)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
           WHERE (SELECT count(*) FROM importacoes WHERE familia_id = ?2 AND criada_em >= ?11
                    AND status IN ('recebida', 'processando')) < ?12
             AND (SELECT count(*) FROM importacoes WHERE familia_id = ?2 AND criada_em >= ?11) < ?13`,
        )
        .bind(
          nova.id, familiaId, nova.contaId, nova.banco, nova.formato, nova.chaveR2,
          nova.hashArquivo, nova.status, nova.criadaPor, agora, desde, LIMITE_EM_ANDAMENTO, LIMITE_POR_24H,
        )
        .run();
      if (resultado.meta.changes === 0) throw new FalhaDeRegra("limite");
    },

    async apagar(familiaId, id) {
      await db.delete(importacoes).where(and(eq(importacoes.familiaId, familiaId), eq(importacoes.id, id)));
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
