/** Formato de `GET /api/v1/contas` e os rótulos da tela. */
export const TIPOS = {
  corrente: "Conta corrente",
  cartao: "Cartão de crédito",
  investimento: "Investimento",
  cofrinho: "Cofrinho",
  cofre_fisico: "Cofre em casa",
} as const;

export const BANCOS = {
  caixa: "Caixa",
  brasilcard: "Brasilcard",
  picpay: "PicPay",
  mercadopago: "Mercado Pago",
  itau: "Itaú",
  nubank: "Nubank",
} as const;

export const GRUPOS: { titulo: string; tipos: (keyof typeof TIPOS)[] }[] = [
  { titulo: "Contas correntes", tipos: ["corrente"] },
  { titulo: "Cartões", tipos: ["cartao"] },
  { titulo: "Reservas", tipos: ["investimento", "cofrinho", "cofre_fisico"] },
];

export interface Conta {
  id: string;
  nome: string;
  tipo: keyof typeof TIPOS;
  banco: keyof typeof BANCOS | null;
  finalConta: string | null;
  saldoInicialCentavos: number;
  saldoCentavos: number;
  arquivadaEm: string | null;
}
