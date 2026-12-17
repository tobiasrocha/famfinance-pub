/** FFN-T09 — o único dado financeiro do filho: só totais, metas visíveis e uma dica. */
import { hojeEmSaoPaulo, mesesDepois } from "@famfinance/core";

import { exigirMembro, type Identidade } from "../../_plataforma/auth/identidade";
import { dicaDoDia, percentualPoupado } from "../domain/resumo-familiar";

export interface MetaDoResumo {
  nome: string;
  progressoPercentual: number;
  atingida: boolean;
}

export interface ResumoFamiliar {
  mes: string;
  valorPoupadoCentavos: number;
  percentual: number | null;
  metaPoupancaPercentual: number | null;
  metas: MetaDoResumo[];
  dica: string;
}

/** Atendidas pelas APIs públicas de `contas`, `lancamentos`, `orcamento` e `metas`. */
export interface PortasDoResumo {
  poupado: {
    porMes(familiaId: string, de: string, ate: string): Promise<ReadonlyMap<string, number>>;
  };
  lancamentos: {
    totaisDoMes(familiaId: string, mes: string): Promise<{ pago: { receitasCentavos: number } }>;
    despesasPagas(familiaId: string, de: string, ate: string): Promise<number>;
  };
  orcamento: {
    doMes(
      familiaId: string,
      mes: string,
    ): Promise<{ limiteCentavos: number | null; consumoCentavos: number }[]>;
  };
  metas: {
    visiveisAosFilhos(familiaId: string): Promise<MetaDoResumo[]>;
    metaDePoupanca(familiaId: string): Promise<number | null>;
  };
}

export async function consultarResumoFamiliar(
  identidade: Identidade,
  portas: PortasDoResumo,
  agora: Date = new Date(),
): Promise<ResumoFamiliar> {
  const { familiaId } = exigirMembro(identidade);
  const hoje = hojeEmSaoPaulo(agora);
  const mes = hoje.slice(0, 7);
  const mesmoDiaAntes = mesesDepois(hoje, -1);
  const [poupado, totais, despesas, despesasAntes, orcamento, metas, metaPoupanca] =
    await Promise.all([
      portas.poupado.porMes(familiaId, mes, mes),
      portas.lancamentos.totaisDoMes(familiaId, mes),
      portas.lancamentos.despesasPagas(familiaId, `${mes}-01`, hoje),
      portas.lancamentos.despesasPagas(
        familiaId,
        `${mesmoDiaAntes.slice(0, 7)}-01`,
        mesmoDiaAntes,
      ),
      portas.orcamento.doMes(familiaId, mes),
      portas.metas.visiveisAosFilhos(familiaId),
      portas.metas.metaDePoupanca(familiaId),
    ]);
  const valorPoupadoCentavos = poupado.get(mes) ?? 0;
  const percentual = percentualPoupado(valorPoupadoCentavos, totais.pago.receitasCentavos);
  // Campo a campo: nada a mais de uma porta pode chegar ao filho (FFN-T09-CA-06).
  return {
    mes,
    valorPoupadoCentavos,
    percentual,
    metaPoupancaPercentual: metaPoupanca,
    metas: metas.map((meta) => ({
      nome: meta.nome,
      progressoPercentual: meta.progressoPercentual,
      atingida: meta.atingida,
    })),
    dica: dicaDoDia(
      {
        valorPoupadoCentavos,
        percentual,
        metaPoupancaPercentual: metaPoupanca,
        despesasCentavos: despesas,
        despesasMesAnteriorCentavos: despesasAntes,
        algumLimiteEstourado: orcamento.some(
          (item) => item.limiteCentavos !== null && item.consumoCentavos > item.limiteCentavos,
        ),
      },
      hoje,
    ),
  };
}
