/** FFN-RF-024 — altera e-mail ou papel, ou ativa/desativa outro membro. */
import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import type { Identidade, Papel } from "../../_plataforma/auth/identidade";
import { FalhaDeRegra } from "@famfinance/core";
import { exigirAdministrador } from "../../_plataforma/auth/identidade";
import { type Membro } from "../domain/membro";

import type { RepositorioUsuarios } from "./repositorio-usuarios";

export interface Alteracao {
  email?: string | undefined;
  papel?: Papel | undefined;
  ativo?: boolean | undefined;
}

export async function alterarMembro(
  identidade: Identidade,
  id: string,
  alteracao: Alteracao,
  usuarios: RepositorioUsuarios,
): Promise<Mudanca<Membro>> {
  const { familiaId, usuarioId } = exigirAdministrador(identidade);
  const atual = await usuarios.buscar(familiaId, id);
  if (atual === undefined) throw new FalhaDeRegra("nao_encontrado");
  // FFN-T10-CA-15: sem auto-alteração, sempre resta um administrador ativo.
  if (id === usuarioId) throw new FalhaDeRegra("regra");

  const novo: Membro = {
    ...atual,
    email: alteracao.email?.toLowerCase() ?? atual.email,
    papel: alteracao.papel ?? atual.papel,
    ativo: alteracao.ativo ?? atual.ativo,
  };
  const resultado = await usuarios.atualizar(familiaId, usuarioId, novo);
  if (resultado === "email_em_uso") throw new FalhaDeRegra("email_em_uso");
  if (resultado === "autor_sem_permissao") throw new FalhaDeRegra("sem_permissao");
  return { entidadeId: id, antes: atual, depois: novo };
}
