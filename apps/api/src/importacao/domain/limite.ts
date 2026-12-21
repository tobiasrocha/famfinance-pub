/** FFN-T04-CA-19 — limite de proteção por família, não de cobrança (FFN-B-068). */
export const LIMITE_EM_ANDAMENTO = 3;
export const LIMITE_POR_24H = 20;
export const JANELA_MS = 24 * 60 * 60 * 1000;

export function limiteExcedido(c: { emAndamento: number; ultimas24h: number }): boolean {
  return c.emAndamento >= LIMITE_EM_ANDAMENTO || c.ultimas24h >= LIMITE_POR_24H;
}
