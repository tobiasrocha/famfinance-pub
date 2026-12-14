/** Adaptador D1/Drizzle do `log_auditoria`; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { logAuditoria, usuarios } from "../../../drizzle/schema";

import type { RepositorioAuditoria } from "./decorator";

const paraJson = (valor: unknown) => (valor === null ? null : JSON.stringify(valor));
const deJson = (texto: string | null): unknown => (texto === null ? null : JSON.parse(texto));

export function criarRepositorioAuditoria(d1: D1Database): RepositorioAuditoria {
  const db = drizzle(d1);
  return {
    async registrar(familiaId, { antes, depois, ...registro }) {
      await db.insert(logAuditoria).values({
        ...registro,
        familiaId,
        antesJson: paraJson(antes),
        depoisJson: paraJson(depois),
      });
    },

    async listar(familiaId, limite) {
      const linhas = await db
        .select({
          id: logAuditoria.id,
          usuarioId: usuarios.id,
          usuarioNome: usuarios.nome,
          entidade: logAuditoria.entidade,
          entidadeId: logAuditoria.entidadeId,
          acao: logAuditoria.acao,
          antesJson: logAuditoria.antesJson,
          depoisJson: logAuditoria.depoisJson,
          em: logAuditoria.em,
        })
        .from(logAuditoria)
        .innerJoin(
          usuarios,
          and(eq(usuarios.id, logAuditoria.usuarioId), eq(usuarios.familiaId, familiaId)),
        )
        .where(eq(logAuditoria.familiaId, familiaId))
        .orderBy(desc(logAuditoria.em), desc(logAuditoria.id))
        .limit(limite);
      return linhas.map(({ antesJson, depoisJson, ...linha }) => ({
        ...linha,
        antes: deJson(antesJson),
        depois: deJson(depoisJson),
      }));
    },
  };
}
