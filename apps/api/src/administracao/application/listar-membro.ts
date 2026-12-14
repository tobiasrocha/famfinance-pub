import type { Identidade } from "../../_plataforma/auth/identidade";
import { exigirAdministrador } from "../../_plataforma/auth/identidade";
import { type Membro } from "../domain/membro";

import type { RepositorioUsuarios } from "./repositorio-usuarios";

export async function listarMembros(
  identidade: Identidade,
  usuarios: RepositorioUsuarios,
): Promise<Membro[]> {
  return usuarios.listar(exigirAdministrador(identidade).familiaId);
}
