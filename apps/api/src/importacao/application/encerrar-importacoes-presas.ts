/** FFN-T04-CA-24 — importação que ficou `recebida` ou `processando` por mais de 2 h é encerrada com erro. */
import type { RepositorioRetencaoImportacoes } from "./portas";

/** Maior que o pior caso de uma execução (30 s de CPU) e menor que a janela de 24 h do limite por família. */
export const TEMPO_MAXIMO_HORAS = 2;

export async function encerrarImportacoesPresas(
  repositorio: RepositorioRetencaoImportacoes,
  agora: Date,
): Promise<{ encerradas: number }> {
  const corte = new Date(agora.getTime() - TEMPO_MAXIMO_HORAS * 60 * 60 * 1000);
  return { encerradas: await repositorio.encerrarPresas(corte.toISOString()) };
}
