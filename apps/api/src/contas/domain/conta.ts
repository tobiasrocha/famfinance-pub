/** FFN-RF-001 — conta da família. */
export const TIPOS_CONTA = [
  "corrente",
  "cartao",
  "investimento",
  "cofrinho",
  "cofre_fisico",
] as const;

export const BANCOS = ["caixa", "brasilcard", "picpay", "mercadopago", "itau", "nubank"] as const;

export type TipoConta = (typeof TIPOS_CONTA)[number];
export type Banco = (typeof BANCOS)[number];

export interface Conta {
  id: string;
  nome: string;
  tipo: TipoConta;
  banco: Banco | null;
  /** Só os 4 últimos dígitos. */
  finalConta: string | null;
  saldoInicialCentavos: number;
  arquivadaEm: string | null;
}

export type ContaComSaldo = Conta & { saldoCentavos: number };

/** Saldo calculado, sem coluna (FFN-04): inicial mais lançamentos pagos e transferências. */
export const comSaldo = (conta: Conta, movimentoCentavos = 0): ContaComSaldo => ({
  ...conta,
  saldoCentavos: conta.saldoInicialCentavos + movimentoCentavos,
});
