import type { PapelDeConvite } from "../domain/membro";
import type { PedidoPendente, Solicitacao } from "../domain/solicitacao-acesso";

export type DecisaoSolicitacao =
  | { decisao: "rejeitar" }
  | { decisao: "autorizar"; papel: PapelDeConvite; novoUsuario: { id: string; nome: string } };

export type ResultadoDecisao =
  | { tipo: "decidida"; reativado: boolean }
  /** Autorizar sem poder criar nem reativar: o e-mail já é de outro usuário. */
  | { tipo: "email_em_uso" }
  | { tipo: "nao_pendente" };

export interface RepositorioSolicitacoesAcesso {
  /** Quem pede ainda não tem família: o app é de uma só (FFN-ADR-007). */
  familiaUnica(): Promise<string | undefined>;
  /** Marca como expiradas as pendentes vencidas; não há Cron ainda. */
  expirarVencidas(familiaId: string, agora: string): Promise<void>;
  temPendente(familiaId: string, email: string): Promise<boolean>;
  /**
   * Grava numa única instrução, e só se o e-mail não tiver pedido desde `desde` e
   * houver menos de `maximoPendentes` pendentes. Devolve `false` se recusar.
   */
  criar(
    familiaId: string,
    pedido: PedidoPendente & { id: string; email: string },
    limites: { desde: string; maximoPendentes: number },
  ): Promise<boolean>;
  /** O pedido mais recente deste e-mail, em qualquer status. */
  buscarUltimaPorEmail(familiaId: string, email: string): Promise<Solicitacao | undefined>;
  /** Do mais recente para o mais antigo. */
  listar(familiaId: string): Promise<Solicitacao[]>;
  buscar(familiaId: string, id: string): Promise<Solicitacao | undefined>;
  /**
   * Decide o pedido só se ainda estiver pendente e não vencido; ao autorizar, cria o
   * usuário (ou reativa o desativado da família com o mesmo e-mail) no mesmo lote.
   * Se algo impedir, nada muda e o pedido segue pendente.
   */
  decidir(
    familiaId: string,
    id: string,
    decisao: DecisaoSolicitacao,
    quando: { autorId: string; agora: string },
  ): Promise<ResultadoDecisao>;
}
