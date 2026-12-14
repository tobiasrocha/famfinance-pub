import type { RelatorioSaldos } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";

/** Atendida pela API pública de `contas`. */
export interface SaldosDasContas {
  ativas(familiaId: string): Promise<RelatorioSaldos["contas"]>;
}

export async function relatorioSaldos(
  identidade: Identidade,
  contas: SaldosDasContas,
): Promise<RelatorioSaldos> {
  const { familiaId } = exigirAdulto(identidade);
  const lista = await contas.ativas(familiaId);
  return {
    contas: lista,
    totalCentavos: lista.reduce((total, conta) => total + conta.saldoCentavos, 0),
  };
}
