/** FFN-T04-CA-19 — barra o envio antes de ler o corpo; "em andamento" conta só as últimas 24 h (FFN-B-068). */
import { FalhaDeRegra } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { limiteExcedido } from "../domain/limite";

import type { RepositorioImportacoes } from "./portas";

const JANELA_MS = 24 * 60 * 60 * 1000;

export async function verificarLimite(
  identidade: Identidade,
  deps: { importacoes: RepositorioImportacoes },
  agora: Date = new Date(),
): Promise<void> {
  const { familiaId } = exigirAdulto(identidade);
  const desde = new Date(agora.getTime() - JANELA_MS).toISOString();
  if (limiteExcedido(await deps.importacoes.contarRecentes(familiaId, desde))) {
    throw new FalhaDeRegra("limite");
  }
}
