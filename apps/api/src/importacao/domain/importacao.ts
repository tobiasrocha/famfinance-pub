/** Tipos do envio e da consulta de importações (FFN-B-062). Domínio puro. */
import type { ErroDeLinha, Formato, TransacaoExtrato } from "./transacao-extrato";

/** O que a fila carrega: só ids, nenhum dado pessoal. */
export interface MensagemImportacao {
  importacaoId: string;
  familiaId: string;
}

/** Transação lida do arquivo, com a chave que a distingue das já importadas. */
export interface LinhaImportada extends TransacaoExtrato {
  chave: string;
}

export type StatusImportacao = "recebida" | "processando" | "concluida" | "erro";

/** O que a auditoria e a resposta do envio guardam: sem nome de arquivo nem número de conta. */
export interface ResumoImportacao {
  id: string;
  contaId: string;
  banco: string;
  formato: Formato;
  status: StatusImportacao;
}

/** O que a consulta devolve: sem chave do R2, hash nem conta (FFN-T04-CA-14). */
export interface ImportacaoConsultada {
  id: string;
  banco: string;
  formato: string;
  status: StatusImportacao;
  totalLinhas: number | null;
  novas: number | null;
  duplicadas: number | null;
  erros: ErroDeLinha[] | null;
  criadaEm: string;
}
