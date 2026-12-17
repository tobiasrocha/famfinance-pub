/** FFN-RF-023 — percentual poupado e dica do dia do resumo familiar. */

/** Arredondado para baixo; sem receita paga, ou com mais resgates que aportes, não há percentual. */
export function percentualPoupado(poupado: number, receitas: number): number | null {
  if (receitas <= 0 || poupado < 0) return null;
  return Math.floor((poupado * 100) / receitas);
}

export interface DadosDaDica {
  valorPoupadoCentavos: number;
  percentual: number | null;
  metaPoupancaPercentual: number | null;
  despesasCentavos: number;
  /** Do mês anterior até o mesmo dia. */
  despesasMesAnteriorCentavos: number;
  algumLimiteEstourado: boolean;
}

/** Catálogo fixo: nenhuma frase leva número, categoria, descrição ou nome (FFN-T09-CA-05). */
const CATALOGO: readonly (readonly [(dados: DadosDaDica) => boolean, string])[] = [
  [
    (d) => d.valorPoupadoCentavos > 0,
    "A família guardou dinheiro este mês. Cada pouquinho ajuda a chegar lá.",
  ],
  [
    (d) =>
      d.percentual !== null &&
      d.metaPoupancaPercentual !== null &&
      d.percentual > d.metaPoupancaPercentual,
    "A família passou da meta de poupança. Mandou muito bem!",
  ],
  [
    (d) => d.valorPoupadoCentavos <= 0,
    "Que tal guardar um pouco este mês? Apagar as luzes já ajuda a economizar.",
  ],
  [
    (d) => d.despesasCentavos < d.despesasMesAnteriorCentavos,
    "A família está gastando menos que no mês passado. Continue assim!",
  ],
  [
    (d) =>
      d.despesasMesAnteriorCentavos > 0 && d.despesasCentavos > d.despesasMesAnteriorCentavos,
    "Os gastos subiram em relação ao mês passado. Antes de pedir algo, pense se precisa mesmo.",
  ],
  [
    (d) => d.algumLimiteEstourado,
    "Um limite de gastos do mês já foi passado. É hora de economizar juntos.",
  ],
  [() => true, "Guardar antes de gastar é um bom jeito de realizar os planos da família."],
];

export function dicasAplicaveis(dados: DadosDaDica): string[] {
  return CATALOGO.filter(([aplica]) => aplica(dados)).map(([, frase]) => frase);
}

/** Troca uma vez por dia entre as que se aplicam; `hoje` é `YYYY-MM-DD`. */
export function dicaDoDia(dados: DadosDaDica, hoje: string): string {
  const aplicaveis = dicasAplicaveis(dados);
  const dia = Date.parse(`${hoje}T00:00:00Z`) / 86_400_000;
  return aplicaveis[dia % aplicaveis.length] as string;
}
