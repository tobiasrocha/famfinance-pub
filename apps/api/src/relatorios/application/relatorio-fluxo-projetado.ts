import { mesesDepois, type RelatorioFluxoProjetado } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";

const MESES = 6;

/** Atendida pela API pública de `contas`. */
export interface SaldoDasContas {
  somarAtivas(familiaId: string): Promise<number>;
}

/** Atendida pela API pública de `lancamentos`. */
export interface FluxoPrevisto {
  porMes(
    familiaId: string,
    mesInicial: string,
    quantidade: number,
    categorias: ReadonlyMap<string, { tipo: "despesa" | "receita" }>,
  ): Promise<ReadonlyMap<string, { receitasCentavos: number; despesasCentavos: number }>>;
}

/** Atendida pela API pública de `administracao`. */
export interface CategoriasDaFamilia {
  porId(familiaId: string): Promise<Map<string, { tipo: "despesa" | "receita" }>>;
}

export async function relatorioFluxoProjetado(
  identidade: Identidade,
  mesInicial: string,
  saldo: SaldoDasContas,
  fluxo: FluxoPrevisto,
  categorias: CategoriasDaFamilia,
): Promise<RelatorioFluxoProjetado> {
  const { familiaId } = exigirAdulto(identidade);
  const [saldoInicialCentavos, porId] = await Promise.all([
    saldo.somarAtivas(familiaId),
    categorias.porId(familiaId),
  ]);
  const previstos = await fluxo.porMes(familiaId, mesInicial, MESES, porId);
  let acumulado = saldoInicialCentavos;
  const meses = Array.from({ length: MESES }, (_, i) =>
    mesesDepois(`${mesInicial}-01`, i).slice(0, 7),
  ).map((mes) => {
    const receitasCentavos = previstos.get(mes)?.receitasCentavos ?? 0;
    const despesasCentavos = previstos.get(mes)?.despesasCentavos ?? 0;
    acumulado += receitasCentavos - despesasCentavos;
    return { mes, receitasCentavos, despesasCentavos, saldoCentavos: acumulado };
  });
  return { saldoInicialCentavos, meses };
}
