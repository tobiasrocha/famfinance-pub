/** Limite de gasto de uma categoria num mês; `null` ao definir remove o limite. */
export interface LimiteDoMes {
  categoriaId: string;
  limiteCentavos: number | null;
}

/** R$ 100 milhões: a soma do painel em centavos não perde precisão (lição do B-029). */
export const LIMITE_MAXIMO_CENTAVOS = 10_000_000_000;
