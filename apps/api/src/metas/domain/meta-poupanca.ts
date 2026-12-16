/** FFN-RF-023 — meta de poupança mensal da família, em % da receita. */
export function percentualValido(valor: number): boolean {
  return Number.isInteger(valor) && valor >= 1 && valor <= 100;
}
