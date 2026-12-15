/** FFN-T08-CA-12 — todas as barras do mês na mesma escala: o maior valor entre gastos e limites. */
export function maximoDaEscala(
  itens: { gastoCentavos: number; limiteCentavos: number | null }[],
): number {
  return Math.max(0, ...itens.flatMap((i) => [i.gastoCentavos, i.limiteCentavos ?? 0]));
}

/** Posição de um valor na barra, de 0 a 100, com uma casa decimal. */
export function posicaoNaEscala(centavos: number, maximo: number): number {
  if (maximo <= 0) return 0;
  return Math.min(100, Math.round((centavos * 1000) / maximo) / 10);
}

/** Escala de valores que podem ser negativos (valor poupado, cartão): o maior em módulo. */
export function maximoAbsoluto(valores: number[]): number {
  return Math.max(0, ...valores.map(Math.abs));
}
