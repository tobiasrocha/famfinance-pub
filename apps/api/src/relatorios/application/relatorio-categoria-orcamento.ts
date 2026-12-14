import type { RelatorioCategoriaOrcamento } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { percentualDoLimite } from "../domain/categoria-orcamento";

/** Atendida pela API pública de `orcamento`. */
export interface OrcamentoDoMes {
  doMes(
    familiaId: string,
    mes: string,
  ): Promise<{ categoriaId: string; limiteCentavos: number | null; consumoCentavos: number }[]>;
}

/** Atendida pela API pública de `administracao`. */
export interface CategoriasDaFamilia {
  porId(familiaId: string): Promise<Map<string, { nome: string; arquivada: boolean }>>;
}

export async function relatorioCategoriaOrcamento(
  identidade: Identidade,
  mes: string,
  orcamento: OrcamentoDoMes,
  categorias: CategoriasDaFamilia,
): Promise<RelatorioCategoriaOrcamento> {
  const { familiaId } = exigirAdulto(identidade);
  const [linhas, porId] = await Promise.all([
    orcamento.doMes(familiaId, mes),
    categorias.porId(familiaId),
  ]);
  const itens: RelatorioCategoriaOrcamento["itens"] = [];
  for (const { categoriaId, limiteCentavos, consumoCentavos } of linhas) {
    const categoria = porId.get(categoriaId);
    if (categoria === undefined) continue;
    if (consumoCentavos === 0 && (categoria.arquivada || limiteCentavos === null)) continue;
    itens.push({
      categoriaId,
      nome: categoria.nome,
      arquivada: categoria.arquivada,
      limiteCentavos,
      gastoCentavos: consumoCentavos,
      percentual: percentualDoLimite(consumoCentavos, limiteCentavos),
    });
  }
  itens.sort((a, b) => b.gastoCentavos - a.gastoCentavos || a.nome.localeCompare(b.nome));
  return { mes, itens };
}
