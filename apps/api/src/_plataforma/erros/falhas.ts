/** Converte falhas de regra de qualquer módulo em respostas RFC 9457. */
import { FalhaDeRegra, type CodigoFalha } from "@famfinance/core";

import { problema } from "./problema";

const STATUS = {
  validacao: 400,
  sem_permissao: 403,
  entrar_com_google: 403,
  nao_encontrado: 404,
  email_em_uso: 409,
  pedido_pendente: 409,
  nome_em_uso: 409,
  estado: 409,
  arquivo_grande: 413,
  regra: 422,
  conta_arquivada: 422,
  categoria_arquivada: 422,
  tipo_categoria: 422,
  contas_iguais: 422,
  tipo_arquivo: 422,
  limite: 429,
} as const satisfies Record<CodigoFalha, number>;

export function respostaDeFalha(erro: Error): Response | undefined {
  return erro instanceof FalhaDeRegra ? problema(STATUS[erro.codigo], erro.codigo) : undefined;
}
