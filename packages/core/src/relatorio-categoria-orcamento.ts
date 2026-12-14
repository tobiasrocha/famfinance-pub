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
