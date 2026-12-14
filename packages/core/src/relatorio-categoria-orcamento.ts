/** Resposta de GET /api/v1/relatorios/categoria-orcamento (FFN-B-043). */
export type RelatorioCategoriaOrcamento = {
  mes: string;
  itens: {
    categoriaId: string;
    nome: string;
    arquivada: boolean;
    limiteCentavos: number | null;
    gastoCentavos: number;
    percentual: number | null;
  }[];
};

/**
 * FFN-T08-CA-05 — porcentagem inteira do limite; sem limite (ou limite 0) não há porcentagem.
 * Acima do limite arredonda para cima: 1.001 de 1.000 é 101%, nunca "100%" ao lado de "estourou".
 */
export function percentualDoLimite(gasto: number, limite: number | null): number | null {
  if (limite === null || limite === 0) return null;
  const bruto = (gasto * 100) / limite;
  return gasto > limite ? Math.ceil(bruto) : Math.floor(bruto);
}
