/** FFN-T10-CA-02 — liga ou desliga uma flag conhecida da própria família. */
import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import type { Identidade } from "../../_plataforma/auth/identidade";
import { FalhaDeRegra } from "@famfinance/core";
import { ehChaveFlag, estadoDasFlags, type Flag } from "../domain/flags";
import { exigirAdministrador } from "../../_plataforma/auth/identidade";

import type { RepositorioFlags } from "./repositorio-flags";

export async function alterarFlag(
  identidade: Identidade,
  chave: string,
  ligada: boolean,
  flags: RepositorioFlags,
): Promise<Mudanca<Flag>> {
  const { familiaId } = exigirAdministrador(identidade);
  if (!ehChaveFlag(chave)) throw new FalhaDeRegra("nao_encontrado");

  const estado = estadoDasFlags(await flags.listar(familiaId));
  const antes = estado.find((flag) => flag.chave === chave) as Flag;
  const depois: Flag = { chave, ligada };
  await flags.gravar(familiaId, depois);
  return { entidadeId: chave, antes, depois };
}
