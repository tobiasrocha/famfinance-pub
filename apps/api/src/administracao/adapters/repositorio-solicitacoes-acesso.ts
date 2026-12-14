/** Adaptador D1 dos pedidos de acesso; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, desc, eq, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { familias, solicitacoesAcesso } from "../../../drizzle/schema";
import type { RepositorioSolicitacoesAcesso } from "../application/repositorio-solicitacoes-acesso";
import type { Solicitacao, StatusSolicitacao } from "../domain/solicitacao-acesso";

export function criarRepositorioSolicitacoesAcesso(d1: D1Database): RepositorioSolicitacoesAcesso {
  const db = drizzle(d1);
  const pendentes = eq(solicitacoesAcesso.status, "pendente");
  const daFamilia = (familiaId: string) => eq(solicitacoesAcesso.familiaId, familiaId);
  const colunas = {
    id: solicitacoesAcesso.id,
    email: solicitacoesAcesso.email,
    nome: solicitacoesAcesso.nome,
    status: solicitacoesAcesso.status,
    criadoEm: solicitacoesAcesso.criadoEm,
    expiraEm: solicitacoesAcesso.expiraEm,
  };
  // O CHECK da tabela garante os quatro valores de status.
  const paraSolicitacao = (linha: Omit<Solicitacao, "status"> & { status: string }) => ({
    ...linha,
    status: linha.status as StatusSolicitacao,
  });

  // Só para escolher o erro depois de uma recusa: o pedido ainda pendente e vigente com
  // o e-mail ocupado por quem não pode ser reativado.
  const emailEmUso = async (familiaId: string, id: string): Promise<boolean> => {
    const linha = await d1
      .prepare(
        `SELECT 1 AS achou FROM solicitacoes_acesso s
         WHERE s.id = ?1 AND s.familia_id = ?2 AND s.status = 'pendente'
           AND EXISTS (
             SELECT 1 FROM usuarios u
             WHERE u.email = s.email AND NOT (u.familia_id = s.familia_id AND u.ativo = 0)
           )`,
      )
      .bind(id, familiaId)
      .first();
    return linha !== null;
  };

  return {
    async familiaUnica() {
      const linha = await db
        .select({ id: familias.id })
        .from(familias)
        .orderBy(familias.criadaEm)
        .limit(1)
        .get();
      return linha?.id;
    },

    async expirarVencidas(familiaId, agora) {
      await db
        .update(solicitacoesAcesso)
        .set({ status: "expirada" })
        .where(and(daFamilia(familiaId), pendentes, lte(solicitacoesAcesso.expiraEm, agora)));
    },

    async temPendente(familiaId, email) {
      const linha = await db
        .select({ id: solicitacoesAcesso.id })
        .from(solicitacoesAcesso)
        .where(and(daFamilia(familiaId), pendentes, eq(solicitacoesAcesso.email, email)))
        .get();
      return linha !== undefined;
    },

    async criar(familiaId, pedido, { desde, maximoPendentes }) {
      // Condições dentro do INSERT: pedidos simultâneos não furam os limites.
      const resultado = await d1
        .prepare(
          `INSERT INTO solicitacoes_acesso (id, familia_id, email, status, criado_em, expira_em)
           SELECT ?1, ?2, ?3, 'pendente', ?4, ?5
           WHERE NOT EXISTS (
             SELECT 1 FROM solicitacoes_acesso
             WHERE familia_id = ?2 AND email = ?3 AND (status = 'pendente' OR criado_em > ?6)
           ) AND (
             SELECT COUNT(*) FROM solicitacoes_acesso WHERE familia_id = ?2 AND status = 'pendente'
           ) < ?7`,
        )
        .bind(
          pedido.id,
          familiaId,
          pedido.email,
          pedido.criadoEm,
          pedido.expiraEm,
          desde,
          maximoPendentes,
        )
        .run();
      return resultado.meta.changes > 0;
    },

    async listar(familiaId) {
      const linhas = await db
        .select(colunas)
        .from(solicitacoesAcesso)
        .where(daFamilia(familiaId))
        .orderBy(desc(solicitacoesAcesso.criadoEm), desc(solicitacoesAcesso.id));
      return linhas.map(paraSolicitacao);
    },

    async buscarUltimaPorEmail(familiaId, email) {
      const linha = await db
        .select(colunas)
        .from(solicitacoesAcesso)
        .where(and(daFamilia(familiaId), eq(solicitacoesAcesso.email, email)))
        .orderBy(desc(solicitacoesAcesso.criadoEm), desc(solicitacoesAcesso.id))
        .limit(1)
        .get();
      return linha === undefined ? undefined : paraSolicitacao(linha);
    },

    async buscar(familiaId, id) {
      const linha = await db
        .select(colunas)
        .from(solicitacoesAcesso)
        .where(and(daFamilia(familiaId), eq(solicitacoesAcesso.id, id)))
        .get();
      return linha === undefined ? undefined : paraSolicitacao(linha);
    },

    async decidir(familiaId, id, decisao, { autorId, agora }) {
      const autorizar = decisao.decisao === "autorizar";
      // Autorizar só vale se o e-mail estiver livre ou for de um desativado da própria
      // família: a condição vai no UPDATE, então o pedido nunca é aprovado sem usuário.
      // Decisões simultâneas também não vencem duas vezes.
      const decidir = d1
        .prepare(
          `UPDATE solicitacoes_acesso
           SET status = ?1, papel_concedido = ?2, decidido_por = ?3, decidido_em = ?4
           WHERE id = ?5 AND familia_id = ?6 AND status = 'pendente' AND expira_em > ?4
             AND (?7 = 0 OR NOT EXISTS (
               SELECT 1 FROM usuarios u
               WHERE u.email = solicitacoes_acesso.email
                 AND NOT (u.familia_id = solicitacoes_acesso.familia_id AND u.ativo = 0)
             ))`,
        )
        .bind(
          autorizar ? "aprovada" : "rejeitada",
          autorizar ? decisao.papel : null,
          autorId,
          agora,
          id,
          familiaId,
          autorizar ? 1 : 0,
        );
      if (!autorizar) {
        const { meta } = await decidir.run();
        return meta.changes > 0 ? { tipo: "decidida", reativado: false } : { tipo: "nao_pendente" };
      }

      // `changes()` vale o UPDATE anterior: sem linha decidida, nada de usuário. O id
      // devolvido mostra se o usuário foi criado (o novo) ou reativado (o antigo).
      const criar = d1
        .prepare(
          `INSERT INTO usuarios (id, familia_id, nome, email, papel, ativo, criado_em)
           SELECT ?1, familia_id, ?2, email, ?3, 1, ?4
           FROM solicitacoes_acesso WHERE id = ?5 AND familia_id = ?6 AND changes() > 0
           ON CONFLICT (email) DO UPDATE SET ativo = 1, papel = excluded.papel
           WHERE usuarios.familia_id = excluded.familia_id AND usuarios.ativo = 0
           RETURNING id`,
        )
        .bind(decisao.novoUsuario.id, decisao.novoUsuario.nome, decisao.papel, agora, id, familiaId);
      const [decidida, usuario] = await d1.batch<{ id: string }>([decidir, criar]);
      if (decidida !== undefined && decidida.meta.changes > 0) {
        return { tipo: "decidida", reativado: usuario?.results[0]?.id !== decisao.novoUsuario.id };
      }
      return (await emailEmUso(familiaId, id)) ? { tipo: "email_em_uso" } : { tipo: "nao_pendente" };
    },
  };
}
