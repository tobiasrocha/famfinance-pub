/** Adaptador D1/Drizzle de `RepositorioIdentidade` (FFN-ADR-005, FFN-ADR-007). */
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { usuarios } from "../../../drizzle/schema";
import { gerarUlid } from "@famfinance/core";

import type { Papel, RepositorioIdentidade } from "./identidade";

export function criarRepositorioIdentidade(d1: D1Database): RepositorioIdentidade {
  const db = drizzle(d1);
  return {
    async buscarMembroAtivo(email) {
      const linha = await db
        .select({ id: usuarios.id, familiaId: usuarios.familiaId, papel: usuarios.papel })
        .from(usuarios)
        .where(and(eq(sql`lower(${usuarios.email})`, email), eq(usuarios.ativo, 1)))
        .get();
      if (linha === undefined) return undefined;
      // O CHECK da tabela garante os três valores de papel.
      return { usuarioId: linha.id, familiaId: linha.familiaId, papel: linha.papel as Papel };
    },

    async existeUsuario() {
      return (await db.select({ id: usuarios.id }).from(usuarios).limit(1).get()) !== undefined;
    },

    async criarPrimeiroAdministrador(email) {
      const familiaId = gerarUlid();
      const agora = new Date().toISOString();
      // `batch` é uma transação: requisições simultâneas não criam duas famílias.
      await d1.batch([
        d1
          .prepare(
            `INSERT INTO familias (id, nome, criada_em)
             SELECT ?1, 'Minha Família', ?2 WHERE NOT EXISTS (SELECT 1 FROM usuarios)`,
          )
          .bind(familiaId, agora),
        d1
          .prepare(
            `INSERT INTO usuarios (id, familia_id, nome, email, papel, ativo, criado_em)
             SELECT ?1, ?2, 'Administrador', ?3, 'administrador', 1, ?4
             WHERE NOT EXISTS (SELECT 1 FROM usuarios)`,
          )
          .bind(gerarUlid(), familiaId, email, agora),
      ]);
    },
  };
}
