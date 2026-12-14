/** FFN-RF-020 — painel do mês, com as definições de D-06. */
export const DIAS_A_VENCER = 7;

export interface Totais {
  receitasCentavos: number;
  despesasCentavos: number;
}

export interface Previsto {
  id: string;
  tipo: "despesa" | "receita";
  descricao: string;
  valorCentavos: number;
  vencimento: string;
}

export type Vencimento = Previsto & { atrasado: boolean };

export interface Painel {
  mes: string;
  atualizadoEm: string;
  saldoContasCentavos: number;
  previsto: Totais;
  pago: Totais;
  vencimentos: Vencimento[];
}

/** Quem vence hoje ainda está em dia. */
export const comAtraso = (previsto: Previsto, hoje: string): Vencimento => ({
  ...previsto,
  atrasado: previsto.vencimento < hoje,
});
