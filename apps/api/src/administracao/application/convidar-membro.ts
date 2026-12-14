/** FFN-T10-CA-01 — o convite já nasce autorizado (FFN-ADR-005). */
import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import type { Identidade } from "../../_plataforma/auth/identidade";
import { gerarUlid } from "@famfinance/core";
import { FalhaDeRegra } from "@famfinance/core";
import { exigirAdministrador } from "../../_plataforma/auth/identidade";
import { type Membro, type PapelDeConvite } from "../domain/membro";

import type { RepositorioUsuarios } from "./repositorio-usuarios";

export interface Convite {
  email: string;
  papel: PapelDeConvite;
  nome?: string | undefined;
}

export async function convidarMembro(
  identidade: Identidade,
  convite: Convite,
  usuarios: RepositorioUsuarios,
): Promise<Mudanca<Membro>> {
  const { familiaId } = exigirAdministrador(identidade);
  const email = convite.email.toLowerCase();
  const membro: Membro = {
    id: gerarUlid(),
    nome: convite.nome ?? email.slice(0, email.indexOf("@")),
    email,
    papel: convite.papel,
    ativo: true,
  };
  if (!(await usuarios.criar(familiaId, membro))) throw new FalhaDeRegra("email_em_uso");
  return { entidadeId: membro.id, antes: null, depois: membro };
}
