/**
 * Quem está logado (FFN-T10-CA-08). Aberto a qualquer pessoa autenticada; quem não
 * é membro só recebe o status do próprio pedido de acesso (FFN-T13-CA-01 e CA-04),
 * sem e-mail, nome nem papel (FFN-ADR-005).
 */
import type { Identidade, Papel } from "../../_plataforma/auth/identidade";
import { flagsAtivas, type ChaveFlag } from "../domain/flags";
import type { PedidoDoEu } from "../domain/solicitacao-acesso";

import type { RepositorioFlags } from "./repositorio-flags";
import type { RepositorioSolicitacoesAcesso } from "./repositorio-solicitacoes-acesso";

export type Eu =
  | { semCadastro: true; solicitacao?: PedidoDoEu }
  | { usuarioId: string; papel: Papel; familiaId: string; flags: ChaveFlag[] };

export async function consultarEu(
  identidade: Identidade,
  agora: Date,
  flags: RepositorioFlags,
  solicitacoes: RepositorioSolicitacoesAcesso,
): Promise<Eu> {
  if (identidade.tipo === "sem_cadastro") {
    const solicitacao = await consultarPedido(identidade.email, agora, solicitacoes);
    return solicitacao === undefined ? { semCadastro: true } : { semCadastro: true, solicitacao };
  }

  const { usuarioId, papel, familiaId } = identidade;
  return { usuarioId, papel, familiaId, flags: flagsAtivas(await flags.listar(familiaId)) };
}

async function consultarPedido(
  email: string,
  agora: Date,
  solicitacoes: RepositorioSolicitacoesAcesso,
): Promise<PedidoDoEu | undefined> {
  const familiaId = await solicitacoes.familiaUnica();
  if (familiaId === undefined) return undefined;

  await solicitacoes.expirarVencidas(familiaId, agora.toISOString());
  const ultima = await solicitacoes.buscarUltimaPorEmail(familiaId, email);
  if (ultima === undefined || ultima.status === "aprovada") return undefined;
  return { status: ultima.status, criadoEm: ultima.criadoEm, expiraEm: ultima.expiraEm };
}
