/** FFN-RF-015 — o orçamento do mês: limite e consumo das categorias que têm um dos dois. */
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";

import type { ConsumoPorCategoria, RepositorioOrcamentos } from "./repositorio-orcamentos";

export interface OrcamentoDoMes {
  mes: string;
  itens: { categoriaId: string; limiteCentavos: number | null; consumoCentavos: number }[];
}

export async function consultarOrcamento(
  identidade: Identidade,
  mes: string,
  repositorio: RepositorioOrcamentos,
  consumo: ConsumoPorCategoria,
): Promise<OrcamentoDoMes> {
  const { familiaId } = exigirAdulto(identidade);
  return { mes, itens: await listarOrcamentoDoMes(familiaId, mes, repositorio, consumo) };
}

/** Sem checar papel: quem chama checa. */
export async function listarOrcamentoDoMes(
  familiaId: string,
  mes: string,
  repositorio: RepositorioOrcamentos,
  consumo: ConsumoPorCategoria,
): Promise<OrcamentoDoMes["itens"]> {
  const [limites, consumos] = await Promise.all([
    repositorio.listar(familiaId, mes),
    consumo.doMes(familiaId, mes),
  ]);
  const porCategoria = new Map<string, number | null>(
    limites.map((limite) => [limite.categoriaId, limite.limiteCentavos]),
  );
  for (const categoriaId of consumos.keys()) {
    if (!porCategoria.has(categoriaId)) porCategoria.set(categoriaId, null);
  }
  return [...porCategoria]
    .map(([categoriaId, limiteCentavos]) => ({
      categoriaId,
      limiteCentavos,
      consumoCentavos: consumos.get(categoriaId) ?? 0,
    }))
    .sort((a, b) => a.categoriaId.localeCompare(b.categoriaId));
}
