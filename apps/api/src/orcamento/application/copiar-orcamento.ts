/** FFN-RF-015 — copiar os limites de um mês para outro, sem sobrescrever o que já existe. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";

import type { RepositorioOrcamentos } from "./repositorio-orcamentos";

export async function copiarOrcamento(
  identidade: Identidade,
  de: string,
  para: string,
  repositorio: RepositorioOrcamentos,
): Promise<Mudanca<{ copiados: number }>> {
  const { familiaId } = exigirAdulto(identidade);
  if (de === para) throw new FalhaDeRegra("regra");
  const copiados = await repositorio.copiar(familiaId, de, para);
  return {
    entidadeId: para,
    antes: null,
    depois: { copiados },
    // Nada entrou: não vira linha no histórico.
    repetida: copiados === 0,
  };
}
