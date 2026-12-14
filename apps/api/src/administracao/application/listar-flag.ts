/** FFN-RF-030 — flags da família, só para o administrador. */
import type { Identidade } from "../../_plataforma/auth/identidade";
import { estadoDasFlags, type Flag } from "../domain/flags";
import { exigirAdministrador } from "../../_plataforma/auth/identidade";

import type { RepositorioFlags } from "./repositorio-flags";

export async function listarFlags(
  identidade: Identidade,
  flags: RepositorioFlags,
): Promise<Flag[]> {
  const { familiaId } = exigirAdministrador(identidade);
  return estadoDasFlags(await flags.listar(familiaId));
}
