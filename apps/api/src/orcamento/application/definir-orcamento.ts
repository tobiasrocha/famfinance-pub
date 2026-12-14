/** FFN-RF-015 — definir ou remover limites de categorias de despesa num mês. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { LIMITE_MAXIMO_CENTAVOS, type LimiteDoMes } from "../domain/orcamento";

import type { RepositorioOrcamentos } from "./repositorio-orcamentos";

/** Categorias da família (`criarConsultaCategorias(d1).porId`). */
export type CategoriasDaFamilia = (
  familiaId: string,
) => Promise<ReadonlyMap<string, { tipo: string; arquivada: boolean }>>;

export async function definirOrcamento(
  identidade: Identidade,
  mes: string,
  limites: LimiteDoMes[],
  repositorio: RepositorioOrcamentos,
  categorias: CategoriasDaFamilia,
): Promise<Mudanca<LimiteDoMes[]>> {
  const { familiaId } = exigirAdulto(identidade);
  if (new Set(limites.map((l) => l.categoriaId)).size !== limites.length) {
    throw new FalhaDeRegra("regra");
  }
  for (const { limiteCentavos } of limites) {
    if (
      limiteCentavos !== null &&
      (limiteCentavos < 0 || limiteCentavos > LIMITE_MAXIMO_CENTAVOS)
    ) {
      throw new FalhaDeRegra("regra");
    }
  }

  const daFamilia = await categorias(familiaId);
  for (const { categoriaId, limiteCentavos } of limites) {
    const categoria = daFamilia.get(categoriaId);
    if (!categoria) throw new FalhaDeRegra("nao_encontrado");
    // Tirar o limite de uma categoria arquivada continua permitido.
    if (limiteCentavos !== null && (categoria.tipo !== "despesa" || categoria.arquivada)) {
      throw new FalhaDeRegra("regra");
    }
  }

  const ids = new Set(limites.map((l) => l.categoriaId));
  const antes = (await repositorio.listar(familiaId, mes)).filter((l) => ids.has(l.categoriaId));
  await repositorio.definir(familiaId, mes, limites);
  return { entidadeId: mes, antes: antes.length > 0 ? antes : null, depois: limites };
}
