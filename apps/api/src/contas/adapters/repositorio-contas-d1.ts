/** Adaptador D1/Drizzle das contas; sempre filtra por `familia_id` (FFN-ADR-007). */
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { contas } from "../../../drizzle/schema";
import type { RepositorioContas } from "../application/repositorio-contas";
import type { Banco, Conta, TipoConta } from "../domain/conta";

const paraConta = (linha: typeof contas.$inferSelect): Conta => ({
  id: linha.id,
  nome: linha.nome,
  tipo: linha.tipo as TipoConta,
  banco: linha.banco as Banco | null,
  finalConta: linha.finalConta,
  saldoInicialCentavos: linha.saldoInicialCentavos,
  arquivadaEm: linha.arquivadoEm,
});

const paraColunas = ({ arquivadaEm, ...conta }: Conta) => ({
  ...conta,
  arquivadoEm: arquivadaEm,
});

export function criarRepositorioContas(d1: D1Database): RepositorioContas {
  const db = drizzle(d1);
  const daFamilia = (familiaId: string) => eq(contas.familiaId, familiaId);
  const umaDaFamilia = (familiaId: string, id: string) =>
    and(daFamilia(familiaId), eq(contas.id, id));

  return {
    async listar(familiaId, incluirArquivadas) {
      const linhas = await db
        .select()
        .from(contas)
        .where(
          and(daFamilia(familiaId), incluirArquivadas ? undefined : isNull(contas.arquivadoEm)),
        )
        .orderBy(contas.nome, contas.id);
      return linhas.map(paraConta);
    },

    async buscar(familiaId, id) {
      const linha = await db.select().from(contas).where(umaDaFamilia(familiaId, id)).get();
      return linha === undefined ? undefined : paraConta(linha);
    },

    async criar(familiaId, conta, criadoEm) {
      const resultado = await db
        .insert(contas)
        .values({ ...paraColunas(conta), familiaId, criadoEm })
        .onConflictDoNothing();
      return resultado.meta.changes > 0;
    },

    async alterar(familiaId, conta) {
      await db.update(contas).set(paraColunas(conta)).where(umaDaFamilia(familiaId, conta.id));
    },
  };
}
