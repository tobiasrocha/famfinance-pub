/** FFN-T06-CA-05 — risco do consumo contra o limite, só com inteiros. */
export type Faixa = "ok" | "perto" | "estourou" | "sem-limite";

export function faixaDoConsumo(consumoCentavos: number, limiteCentavos: number | null): Faixa {
  if (limiteCentavos === null) return "sem-limite";
  if (consumoCentavos > limiteCentavos) return "estourou";
  return consumoCentavos * 100 >= limiteCentavos * 80 && consumoCentavos > 0 ? "perto" : "ok";
}
