import { type RelatorioEvolucao, ultimosMeses } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";

/** Atendida pela API pública de `lancamentos`. */
export interface PagosPorMes {
  pagosPorMes(
    familiaId: string,
    de: string,
    ate: string,
  ): Promise<ReadonlyMap<string, { receitasCentavos: number; despesasCentavos: number }>>;
}

/** Atendida pela API pública de `contas`. */
export interface PoupadoPorMes {
  porMes(familiaId: string, de: string, ate: string): Promise<ReadonlyMap<string, number>>;
}

export async function relatorioEvolucao(
  identidade: Identidade,
  mes: string,
  lancamentos: PagosPorMes,
  contas: PoupadoPorMes,
): Promise<RelatorioEvolucao> {
  const { familiaId } = exigirAdulto(identidade);
  const lista = ultimosMeses(mes, 12);
  const [de, ate] = [lista[0] ?? mes, mes];
  const [pagos, poupado] = await Promise.all([
    lancamentos.pagosPorMes(familiaId, de, ate),
    contas.porMes(familiaId, de, ate),
  ]);
  return {
    mes,
    meses: lista.map((m) => ({
      mes: m,
      receitasCentavos: pagos.get(m)?.receitasCentavos ?? 0,
      despesasCentavos: pagos.get(m)?.despesasCentavos ?? 0,
      poupadoCentavos: poupado.get(m) ?? 0,
    })),
  };
}
