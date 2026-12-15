/** Resposta de GET /api/v1/relatorios/evolucao-12-meses (FFN-B-044). */
export type RelatorioEvolucao = {
  /** Último mês da série. */
  mes: string;
  /** Sempre 12, do mais antigo ao mais recente, com zeros nos meses sem movimento. */
  meses: {
    mes: string;
    receitasCentavos: number;
    despesasCentavos: number;
    /** Aportes menos resgates de reserva; pode ser negativo. */
    poupadoCentavos: number;
  }[];
};

/** Resposta de GET /api/v1/relatorios/saldos (FFN-B-044): contas ativas, saldo de agora. */
export type RelatorioSaldos = {
  contas: { id: string; nome: string; tipo: string; saldoCentavos: number }[];
  totalCentavos: number;
};

/** Os `quantidade` meses terminando em `mesFinal` (`YYYY-MM`), do mais antigo ao mais recente. */
export function ultimosMeses(mesFinal: string, quantidade: number): string[] {
  const [ano = 0, mes = 1] = mesFinal.split("-").map(Number);
  return Array.from({ length: quantidade }, (_, i) => {
    const data = new Date(Date.UTC(ano, mes - 1 - (quantidade - 1 - i), 1));
    return data.toISOString().slice(0, 7);
  });
}

/** Resposta de GET /api/v1/relatorios/fluxo-projetado (FFN-B-045): 6 meses a partir do atual. */
export type RelatorioFluxoProjetado = {
  /** Saldo das contas ativas hoje; o primeiro mês parte dele. */
  saldoInicialCentavos: number;
  /** Sempre 6; o saldo de cada mês parte do anterior e pode ser negativo. */
  meses: {
    mes: string;
    receitasCentavos: number;
    despesasCentavos: number;
    saldoCentavos: number;
  }[];
};
