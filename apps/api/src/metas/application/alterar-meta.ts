/** FFN-RF-023 — o adulto liga ou desliga a visibilidade da meta aos filhos. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import type { Meta } from "../domain/meta";

import type { RepositorioMetas } from "./repositorio-metas";

export async function alterarMeta(
  identidade: Identidade,
  id: string,
  entrada: { visivelFilhos: boolean },
  repositorio: RepositorioMetas,
): Promise<Mudanca<Meta>> {
  const { familiaId } = exigirAdulto(identidade);
  const antes = await repositorio.buscar(familiaId, id);
  if (!antes) throw new FalhaDeRegra("nao_encontrado");
  if (antes.visivelFilhos === entrada.visivelFilhos) {
    return { entidadeId: id, antes, depois: antes, repetida: true };
  }
  if (!(await repositorio.alterarVisibilidade(familiaId, id, entrada.visivelFilhos))) {
    throw new FalhaDeRegra("nao_encontrado");
  }
  return { entidadeId: id, antes, depois: { ...antes, visivelFilhos: entrada.visivelFilhos } };
}
