import { hojeEmSaoPaulo, somarDias } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import {
  comAtraso,
  DIAS_A_VENCER,
  type Painel,
  type Previsto,
  type Totais,
} from "../domain/painel";

/** Atendida pela API pública de `contas`. */
export interface SaldoDasContas {
  somarAtivas(familiaId: string): Promise<number>;
}

/** Atendida pela API pública de `lancamentos`. */
export interface ResumoLancamentos {
  totaisDoMes(familiaId: string, mes: string): Promise<{ previsto: Totais; pago: Totais }>;
  /** Do vencimento mais antigo para o mais recente. */
  previstosAte(familiaId: string, data: string): Promise<Previsto[]>;
}

/** Sem `mes`, vale o mês corrente. Saldo e vencimentos são sempre os de agora. */
export async function consultarPainel(
  identidade: Identidade,
  mes: string | undefined,
  contas: SaldoDasContas,
  lancamentos: ResumoLancamentos,
  agora: Date = new Date(),
): Promise<Painel> {
  const { familiaId } = exigirAdulto(identidade);
  const hoje = hojeEmSaoPaulo(agora);
  const mesPedido = mes ?? hoje.slice(0, 7);
  const [saldoContasCentavos, totais, previstos] = await Promise.all([
    contas.somarAtivas(familiaId),
    lancamentos.totaisDoMes(familiaId, mesPedido),
    lancamentos.previstosAte(familiaId, somarDias(hoje, DIAS_A_VENCER)),
  ]);
  return {
    mes: mesPedido,
    atualizadoEm: agora.toISOString(),
    saldoContasCentavos,
    ...totais,
    vencimentos: previstos.map((previsto) => comAtraso(previsto, hoje)),
  };
}
