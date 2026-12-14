/** FFN-T10-CA-12 — o administrador autoriza (com papel) ou rejeita um pedido de acesso. */
import { FalhaDeRegra, gerarUlid } from "@famfinance/core";
import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdministrador, type Identidade } from "../../_plataforma/auth/identidade";
import type { PapelDeConvite } from "../domain/membro";
import { podeDecidir, type Solicitacao } from "../domain/solicitacao-acesso";

import type { RepositorioSolicitacoesAcesso } from "./repositorio-solicitacoes-acesso";

export type Decisao =
  | { decisao: "rejeitar" }
  | { decisao: "autorizar"; papel: PapelDeConvite };

/** O que vai para o histórico: nunca e-mail nem nome de quem pediu. */
export type DecisaoRegistrada = Decisao & { reativado?: boolean };

export interface DecisaoTomada {
  /** O pedido já decidido, para a resposta; nunca vai para o histórico. */
  solicitacao: Solicitacao;
  mudanca: Mudanca<DecisaoRegistrada>;
}

export async function decidirSolicitacaoAcesso(
  identidade: Identidade,
  id: string,
  decisao: Decisao,
  agora: Date,
  solicitacoes: RepositorioSolicitacoesAcesso,
): Promise<DecisaoTomada> {
  const { familiaId, usuarioId } = exigirAdministrador(identidade);
  const pedido = await solicitacoes.buscar(familiaId, id);
  if (pedido === undefined) throw new FalhaDeRegra("nao_encontrado");
  if (!podeDecidir(pedido, agora)) throw new FalhaDeRegra("estado");

  const novoUsuario = {
    id: gerarUlid(agora.getTime()),
    nome: pedido.nome ?? pedido.email.slice(0, pedido.email.indexOf("@")),
  };
  const resultado = await solicitacoes.decidir(
    familiaId,
    id,
    decisao.decisao === "autorizar" ? { ...decisao, novoUsuario } : decisao,
    { autorId: usuarioId, agora: agora.toISOString() },
  );
  if (resultado.tipo === "email_em_uso") throw new FalhaDeRegra("email_em_uso");
  if (resultado.tipo === "nao_pendente") throw new FalhaDeRegra("estado");

  const registrada =
    decisao.decisao === "autorizar" ? { ...decisao, reativado: resultado.reativado } : decisao;
  return {
    solicitacao: { ...pedido, status: decisao.decisao === "autorizar" ? "aprovada" : "rejeitada" },
    mudanca: { entidadeId: id, antes: null, depois: registrada },
  };
}
