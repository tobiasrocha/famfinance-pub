/** Adaptador D1/Drizzle dos membros; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { usuarios } from "../../../drizzle/schema";
import type { Papel } from "../../_plataforma/auth/identidade";
import type { RepositorioUsuarios } from "../application/repositorio-usuarios";

export function criarRepositorioUsuarios(d1: D1Database): RepositorioUsuarios {
  const db = drizzle(d1);
  const colunas = {
    id: usuarios.id,
    nome: usuarios.nome,
    email: usuarios.email,
    papel: usuarios.papel,
    ativo: usuarios.ativo,
  };
  // O CHECK da tabela garante os três valores de papel.
  const paraMembro = (linha: {
    id: string;
    nome: string;
    email: string;
    papel: string;
    ativo: number;
  }) => ({ ...linha, papel: linha.papel as Papel, ativo: linha.ativo === 1 });
  const daFamilia = (familiaId: string, id: string) =>
    and(eq(usuarios.familiaId, familiaId), eq(usuarios.id, id));

  return {
    async listar(familiaId) {
      const linhas = await db
        .select(colunas)
        .from(usuarios)
        .where(eq(usuarios.familiaId, familiaId))
        .orderBy(usuarios.nome);
      return linhas.map(paraMembro);
    },

    async buscar(familiaId, id) {
      const linha = await db.select(colunas).from(usuarios).where(daFamilia(familiaId, id)).get();
      return linha === undefined ? undefined : paraMembro(linha);
    },

    async criar(familiaId, membro) {
      const criados = await db
        .insert(usuarios)
        .values({
          ...membro,
          familiaId,
          ativo: membro.ativo ? 1 : 0,
          criadoEm: new Date().toISOString(),
        })
        .onConflictDoNothing({ target: usuarios.email })
        .returning({ id: usuarios.id });
      return criados.length === 1;
    },

    async atualizar(familiaId, autorId, membro) {
      try {
        // A condição sobre o autor vai no próprio UPDATE: dois administradores não
        // conseguem rebaixar um ao outro ao mesmo tempo.
        const resultado = await d1
          .prepare(
            `UPDATE usuarios SET email = ?1, papel = ?2, ativo = ?3
             WHERE familia_id = ?4 AND id = ?5 AND EXISTS (
               SELECT 1 FROM usuarios
               WHERE familia_id = ?4 AND id = ?6 AND papel = 'administrador' AND ativo = 1
             )`,
          )
          .bind(membro.email, membro.papel, membro.ativo ? 1 : 0, familiaId, membro.id, autorId)
          .run();
        return resultado.meta.changes === 0 ? "autor_sem_permissao" : "atualizado";
      } catch (erro) {
        if (String(erro).includes("UNIQUE constraint failed: usuarios.email")) {
          return "email_em_uso";
        }
        throw erro;
      }
    },
  };
}
