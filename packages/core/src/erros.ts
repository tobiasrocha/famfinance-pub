/** Falha de regra de negócio. O código é fixo, sem dado do usuário (FFN-05). */
export type CodigoFalha =
  | "validacao"
  | "sem_permissao"
  | "entrar_com_google"
  | "nao_encontrado"
  | "email_em_uso"
  | "pedido_pendente"
  | "nome_em_uso"
  | "estado"
  | "arquivo_grande"
  | "regra"
  | "conta_arquivada"
  | "categoria_arquivada"
  | "tipo_categoria"
  | "contas_iguais"
  | "tipo_arquivo"
  | "limite";

export class FalhaDeRegra extends Error {
  override name = "FalhaDeRegra";

  constructor(readonly codigo: CodigoFalha) {
    super(codigo);
  }
}
