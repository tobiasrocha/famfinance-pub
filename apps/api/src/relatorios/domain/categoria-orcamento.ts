/** FFN-T08 — porcentagem inteira do limite; sem limite (ou limite 0) não há porcentagem. */
export function percentualDoLimite(gasto: number, limite: number | null): number | null {
  if (limite === null || limite === 0) return null;
  return Math.floor((gasto * 100) / limite);
}
