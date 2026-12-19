/** FFN-T04-CA-14 — status, contagens e erros por linha da própria família. */
import { FalhaDeRegra } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import type { ImportacaoConsultada } from "../domain/importacao";

import type { RepositorioImportacoes } from "./portas";

export async function consultarImportacao(
  identidade: Identidade,
  id: string,
  { importacoes }: { importacoes: RepositorioImportacoes },
): Promise<ImportacaoConsultada> {
  const { familiaId } = exigirAdulto(identidade);
  const importacao = await importacoes.buscar(familiaId, id);
  if (!importacao) throw new FalhaDeRegra("nao_encontrado");
  return importacao;
}
