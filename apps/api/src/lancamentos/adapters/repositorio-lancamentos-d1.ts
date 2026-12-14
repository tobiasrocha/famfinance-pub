/** Adaptador D1/Drizzle; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, desc, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { categorias, lancamentos } from "../../../drizzle/schema";
import type { RepositorioLancamentos } from "../application/portas";
import { paraBusca, type Lancamento } from "../domain/lancamento";

const COLUNAS = {
  id: lancamentos.id,
  tipo: lancamentos.tipo,
  estado: lancamentos.estado,
  contaId: lancamentos.contaId,
  categoriaId: lancamentos.categoriaId,
  descricao: lancamentos.descricao,
  valorCentavos: lancamentos.valorCentavos,
  jurosDescontoCentavos: lancamentos.jurosDescontoCentavos,
  vencimento: lancamentos.vencimento,
  pagoEm: lancamentos.pagoEm,
  parcelamentoId: lancamentos.parcelamentoId,
  parcelaNumero: lancamentos.parcelaNumero,
  recorrenciaId: lancamentos.recorrenciaId,
};

export function criarRepositorioLancamentos(d1: D1Database): RepositorioLancamentos {
  const db = drizzle(d1);
  const daFamilia = (familiaId: string) => eq(lancamentos.familiaId, familiaId);

  return {
    async buscar(familiaId, id) {
      const linha = await db
        .select(COLUNAS)
        .from(lancamentos)
        .where(and(daFamilia(familiaId), eq(lancamentos.id, id)))
        .get();
      return linha as Lancamento | undefined;
    },

    async criar(familiaId, lancamento, autorId, agora) {
      const resultado = await db
        .insert(lancamentos)
        .values({
          ...lancamento,
          familiaId,
          descricaoBusca: paraBusca(lancamento.descricao),
          criadoPor: autorId,
          criadoEm: agora,
          atualizadoEm: agora,
        })
        .onConflictDoNothing();
      return resultado.meta.changes > 0;
    },

    async alterar(familiaId, { id, ...lancamento }, estadoAnterior, agora) {
      const resultado = await db
        .update(lancamentos)
        .set({
          ...lancamento,
          descricaoBusca: paraBusca(lancamento.descricao),
          atualizadoEm: agora,
        })
        .where(
          and(daFamilia(familiaId), eq(lancamentos.id, id), eq(lancamentos.estado, estadoAnterior)),
        );
      return resultado.meta.changes > 0;
    },

    async listar(familiaId, { de, ate, depoisDe, limite, ...filtro }) {
      const { q, categoriaId, contaId, valorMin, valorMax, estado, tipo } = filtro;
      const linhas = await db
        .select(COLUNAS)
        .from(lancamentos)
        .where(
          and(
            daFamilia(familiaId),
            de === undefined ? undefined : gte(lancamentos.vencimento, de),
            ate === undefined ? undefined : lte(lancamentos.vencimento, ate),
            // `instr` em vez de LIKE: `%` e `_` digitados são só texto.
            q ? sql`instr(${lancamentos.descricaoBusca}, ${paraBusca(q)}) > 0` : undefined,
            categoriaId === undefined
              ? undefined
              : inArray(
                  lancamentos.categoriaId,
                  db
                    .select({ id: categorias.id })
                    .from(categorias)
                    .where(
                      and(
                        eq(categorias.familiaId, familiaId),
                        or(eq(categorias.id, categoriaId), eq(categorias.paiId, categoriaId)),
                      ),
                    ),
                ),
            contaId === undefined ? undefined : eq(lancamentos.contaId, contaId),
            valorMin === undefined ? undefined : gte(lancamentos.valorCentavos, valorMin),
            valorMax === undefined ? undefined : lte(lancamentos.valorCentavos, valorMax),
            estado === undefined ? undefined : eq(lancamentos.estado, estado),
            tipo === undefined ? undefined : eq(lancamentos.tipo, tipo),
            depoisDe &&
              or(
                lt(lancamentos.vencimento, depoisDe.vencimento),
                and(
                  eq(lancamentos.vencimento, depoisDe.vencimento),
                  lt(lancamentos.id, depoisDe.id),
                ),
              ),
          ),
        )
        .orderBy(desc(lancamentos.vencimento), desc(lancamentos.id))
        .limit(limite);
      return linhas as Lancamento[];
    },
  };
}
