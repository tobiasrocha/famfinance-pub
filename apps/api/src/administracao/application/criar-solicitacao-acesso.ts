/** FFN-T13-CA-01 — pessoa autenticada pelo Access, sem cadastro, pede acesso. */
import type { Identidade } from "../../_plataforma/auth/identidade";
import { gerarUlid } from "@famfinance/core";
import { FalhaDeRegra } from "@famfinance/core";
import {
  INTERVALO_ENTRE_PEDIDOS_MS,
  MAXIMO_PENDENTES,
  novoPedido,
  type PedidoPendente,
} from "../domain/solicitacao-acesso";

import type { RepositorioSolicitacoesAcesso } from "./repositorio-solicitacoes-acesso";

export async function criarSolicitacaoAcesso(
  identidade: Identidade,
  agora: Date,
  solicitacoes: RepositorioSolicitacoesAcesso,
): Promise<PedidoPendente> {
  if (identidade.tipo !== "sem_cadastro") throw new FalhaDeRegra("sem_permissao");
  const familiaId = await solicitacoes.familiaUnica();
  if (familiaId === undefined) throw new FalhaDeRegra("regra");

  const pedido = novoPedido(agora);
  await solicitacoes.expirarVencidas(familiaId, pedido.criadoEm);
  const criado = await solicitacoes.criar(
    familiaId,
    { ...pedido, id: gerarUlid(agora.getTime()), email: identidade.email },
    {
      desde: new Date(agora.getTime() - INTERVALO_ENTRE_PEDIDOS_MS).toISOString(),
      maximoPendentes: MAXIMO_PENDENTES,
    },
  );
  if (!criado) {
    const repetido = await solicitacoes.temPendente(familiaId, identidade.email);
    throw new FalhaDeRegra(repetido ? "pedido_pendente" : "limite");
  }
  return pedido;
}
