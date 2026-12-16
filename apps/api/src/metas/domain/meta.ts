/** FFN-RF-017 — meta ligada a uma conta de reserva. */
export interface Meta {
  id: string;
  nome: string;
  contaReservaId: string;
  valorAlvoCentavos: number;
  /** Mês `YYYY-MM`; sem prazo é `null`. */
  prazo: string | null;
  criadaEm: string;
  /** FFN-RF-023: o filho vê só nome e progresso das metas marcadas. */
  visivelFilhos: boolean;
  /** FFN-RF-035: instante em que foi arquivada; `null` = meta ativa. */
  arquivadaEm: string | null;
}

/** R$ 100 milhões: o mesmo teto do orçamento. */
export const VALOR_ALVO_MAXIMO_CENTAVOS = 10_000_000_000;

export const TIPOS_RESERVA: readonly string[] = ["investimento", "cofrinho", "cofre_fisico"];

/** Inteiro de 0 a 100; saldo negativo conta 0 e o resto da divisão é descartado. */
export function progressoDaMeta(
  saldoCentavos: number,
  alvoCentavos: number,
): { progressoPercentual: number; atingida: boolean } {
  const bruto = Math.floor((Math.max(saldoCentavos, 0) * 100) / alvoCentavos);
  return { progressoPercentual: Math.min(bruto, 100), atingida: saldoCentavos >= alvoCentavos };
}
