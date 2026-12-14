/** Adaptador D1/Drizzle das transferências; sempre filtra por `familia_id`. */
import { and, desc, eq, isNull, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { transferencias } from "../../../drizzle/schema";
import type { RepositorioTransferencias } from "../application/repositorio-transferencias";
import type { TipoTransferencia, Transferencia } from "../domain/transferencia";

const paraTransferencia = (linha: typeof transferencias.$inferSelect): Transferencia => ({
  id: linha.id,
  contaOrigemId: linha.contaOrigemId,
  contaDestinoId: linha.contaDestinoId,
  valorCentavos: linha.valorCentavos,
  data: linha.data,
  tipo: linha.tipo as TipoTransferencia,
  canceladaEm: linha.canceladaEm,
});

export function criarRepositorioTransferencias(d1: D1Database): RepositorioTransferencias {
  const db = drizzle(d1);
  const daFamilia = (familiaId: string) => eq(transferencias.familiaId, familiaId);
  const umaDaFamilia = (familiaId: string, id: string) =>
    and(daFamilia(familiaId), eq(transferencias.id, id));
  const doMes = (familiaId: string, mes: string) =>
    and(daFamilia(familiaId), like(transferencias.data, `${mes}-%`));

  return {
    async buscar(familiaId, id) {
      const linha = await db.select().from(transferencias).where(umaDaFamilia(familiaId, id)).get();
      return linha === undefined ? undefined : paraTransferencia(linha);
    },

    async listar(familiaId, mes) {
      const linhas = await db
        .select()
        .from(transferencias)
        .where(doMes(familiaId, mes))
        .orderBy(desc(transferencias.data), desc(transferencias.id));
      return linhas.map(paraTransferencia);
    },

    async criar(familiaId, transferencia, criadoEm) {
      const resultado = await db
        .insert(transferencias)
        .values({ ...transferencia, familiaId, criadoEm })
        .onConflictDoNothing();
      return resultado.meta.changes > 0;
    },

    async cancelar(familiaId, id, em) {
      const resultado = await db
        .update(transferencias)
        .set({ canceladaEm: em })
        .where(and(umaDaFamilia(familiaId, id), isNull(transferencias.canceladaEm)));
      return resultado.meta.changes > 0;
    },

    async poupado(familiaId, mes) {
      const linha = await db
        .select({
          total: sql<number>`COALESCE(SUM(CASE ${transferencias.tipo}
            WHEN 'aporte_reserva' THEN ${transferencias.valorCentavos}
            WHEN 'resgate_reserva' THEN -${transferencias.valorCentavos}
            ELSE 0 END), 0)`,
        })
        .from(transferencias)
        .where(and(doMes(familiaId, mes), isNull(transferencias.canceladaEm)))
        .get();
      return linha?.total ?? 0;
    },
  };
}
