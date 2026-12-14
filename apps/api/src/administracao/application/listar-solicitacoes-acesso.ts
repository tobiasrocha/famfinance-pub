/** FFN-T10-CA-11 — pedidos de acesso da família, só para o administrador. */
import { exigirAdministrador, type Identidade } from "../../_plataforma/auth/identidade";
import type { Solicitacao } from "../domain/solicitacao-acesso";

import type { RepositorioSolicitacoesAcesso } from "./repositorio-solicitacoes-acesso";

export async function listarSolicitacoesAcesso(
  identidade: Identidade,
  agora: Date,
  solicitacoes: RepositorioSolicitacoesAcesso,
): Promise<Solicitacao[]> {
  const { familiaId } = exigirAdministrador(identidade);
  await solicitacoes.expirarVencidas(familiaId, agora.toISOString());
  return solicitacoes.listar(familiaId);
}
