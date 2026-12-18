/** API pública do módulo `importacao` (FFN-B-061): só leitura de extratos, sem gravar. */
export { chavesDoExtrato } from "./domain/chave-duplicidade";
export { lerExtrato } from "./domain/ler-extrato";
export { ERRO_LAYOUT } from "./domain/transacao-extrato";
export type {
  ErroDeLinha,
  ExtratoLido,
  Formato,
  ResultadoLeitura,
  TransacaoExtrato,
} from "./domain/transacao-extrato";
