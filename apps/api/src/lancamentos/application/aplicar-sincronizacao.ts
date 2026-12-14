/** FFN-ADR-012 — aplica o que o aparelho guardou, um item por vez. Offline só cria. */
import { FalhaDeRegra, type CodigoFalha } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";

import type { NovoLancamento } from "./criar-lancamento";

export interface Operacao {
  clientId: string;
  /** `undefined`: o conteúdo não passou na validação. */
  dados: NovoLancamento | undefined;
}

export interface ResultadoDaOperacao {
  clientId: string;
  resultado: "aplicada" | "duplicada" | "rejeitada";
  motivo?: CodigoFalha;
}

export async function aplicarSincronizacao(
  identidade: Identidade,
  operacoes: Operacao[],
  criar: (id: string, dados: NovoLancamento) => Promise<{ repetida: boolean }>,
): Promise<ResultadoDaOperacao[]> {
  // Antes do laço: sem permissão é 403, não uma lista de rejeições.
  exigirAdulto(identidade);
  const resultados: ResultadoDaOperacao[] = [];
  for (const { clientId, dados } of operacoes) {
    if (dados === undefined) {
      resultados.push({ clientId, resultado: "rejeitada", motivo: "validacao" });
      continue;
    }
    try {
      const { repetida } = await criar(clientId, dados);
      resultados.push({ clientId, resultado: repetida ? "duplicada" : "aplicada" });
    } catch (erro) {
      // Falha do servidor sobe como 500: o aparelho reenvia e o que já entrou vira duplicada.
      if (!(erro instanceof FalhaDeRegra)) throw erro;
      resultados.push({ clientId, resultado: "rejeitada", motivo: erro.codigo });
    }
  }
  return resultados;
}
