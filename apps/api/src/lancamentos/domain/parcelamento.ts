/** FFN-RN-004 — parcela é o piso do total dividido; a sobra vai na última. */
import { mesesDepois } from "@famfinance/core";

export function parcelar(totalCentavos: number, parcelas: number, primeiroVencimento: string) {
  const base = Math.floor(totalCentavos / parcelas);
  return Array.from({ length: parcelas }, (_, i) => ({
    parcelaNumero: i + 1,
    valorCentavos: i === parcelas - 1 ? totalCentavos - base * i : base,
    // Sempre a partir da primeira data: o ajuste de um mês curto não se acumula.
    vencimento: mesesDepois(primeiroVencimento, i),
  }));
}
