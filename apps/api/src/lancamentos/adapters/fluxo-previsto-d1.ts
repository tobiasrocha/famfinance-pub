import { mesesDepois } from "@famfinance/core";

import { projetarRecorrencias } from "../domain/recorrencia";

import { criarRepositorioRecorrencias } from "./repositorio-recorrencias-d1";

type Totais = { receitasCentavos: number; despesasCentavos: number };

/** Previstos, parcelas e recorrências ainda não geradas, somados por mês; só leitura. */
export function criarFluxoPrevisto(d1: D1Database) {
  const recorrencias = criarRepositorioRecorrencias(d1);
  return {
    /** Atrasados entram no mês inicial; o que passa do último mês fica de fora. */
    async porMes(
      familiaId: string,
      mesInicial: string,
      quantidade: number,
      categorias: ReadonlyMap<string, { tipo: "despesa" | "receita" }>,
    ): Promise<Map<string, Totais>> {
      const ultimo = mesesDepois(`${mesInicial}-01`, quantidade - 1).slice(0, 7);
      // Uma consulta só para previstos e competências geradas: o par fica consistente.
      const [{ results }, regras] = await Promise.all([
        d1
          .prepare(
            `SELECT tipo, estado, vencimento, valor_centavos AS valor, recorrencia_id AS recorrenciaId,
               competencia
             FROM lancamentos
             WHERE familia_id = ?
               AND (estado = 'previsto' OR (recorrencia_id IS NOT NULL AND competencia >= ?))`,
          )
          .bind(familiaId, mesInicial)
          .all<{
            tipo: "receita" | "despesa";
            estado: string;
            vencimento: string;
            valor: number;
            recorrenciaId: string | null;
            competencia: string | null;
          }>(),
        recorrencias.listar(familiaId),
      ]);

      const porMes = new Map<string, Totais>();
      const somar = (mes: string, tipo: "receita" | "despesa", valor: number) => {
        const atual = porMes.get(mes) ?? { receitasCentavos: 0, despesasCentavos: 0 };
        atual[tipo === "receita" ? "receitasCentavos" : "despesasCentavos"] += valor;
        porMes.set(mes, atual);
      };

      const geradas = new Set<string>();
      for (const linha of results) {
        if (linha.recorrenciaId !== null && linha.competencia !== null) {
          geradas.add(`${linha.recorrenciaId}|${linha.competencia}`);
        }
        if (linha.estado !== "previsto") continue;
        const mes = linha.vencimento.slice(0, 7);
        if (mes > ultimo) continue;
        somar(mes < mesInicial ? mesInicial : mes, linha.tipo, linha.valor);
      }
      for (const p of projetarRecorrencias(regras, geradas, mesInicial, quantidade)) {
        const categoria = categorias.get(p.categoriaId);
        if (categoria !== undefined) somar(p.competencia, categoria.tipo, p.valorCentavos);
      }
      return porMes;
    },
  };
}
