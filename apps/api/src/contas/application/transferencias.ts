/** FFN-RF-007 — registrar, listar e cancelar transferências. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { tipoDaTransferencia, type Transferencia } from "../domain/transferencia";

import type { RepositorioContas } from "./repositorio-contas";
import type { RepositorioTransferencias } from "./repositorio-transferencias";

export type NovaTransferencia = Pick<
  Transferencia,
  "contaOrigemId" | "contaDestinoId" | "valorCentavos" | "data"
>;

const semMudanca = (atual: Transferencia): Mudanca<Transferencia> => ({
  entidadeId: atual.id,
  antes: null,
  depois: atual,
  repetida: true,
});

export async function registrarTransferencia(
  identidade: Identidade,
  id: string,
  dados: NovaTransferencia,
  contas: RepositorioContas,
  transferencias: RepositorioTransferencias,
): Promise<Mudanca<Transferencia>> {
  const { familiaId } = exigirAdulto(identidade);
  const anterior = await transferencias.buscar(familiaId, id);
  if (anterior) return semMudanca(anterior);
  if (dados.contaOrigemId === dados.contaDestinoId) throw new FalhaDeRegra("contas_iguais");

  const origem = await contas.buscar(familiaId, dados.contaOrigemId);
  const destino = await contas.buscar(familiaId, dados.contaDestinoId);
  if (!origem || !destino) throw new FalhaDeRegra("nao_encontrado");
  if (origem.arquivadaEm !== null || destino.arquivadaEm !== null) {
    throw new FalhaDeRegra("conta_arquivada");
  }

  const transferencia: Transferencia = {
    id,
    ...dados,
    tipo: tipoDaTransferencia(origem.tipo, destino.tipo),
    canceladaEm: null,
  };
  if (await transferencias.criar(familiaId, transferencia, new Date().toISOString())) {
    return { entidadeId: id, antes: null, depois: transferencia };
  }
  const existente = await transferencias.buscar(familiaId, id);
  // Id usado fora desta família: não revela nada sobre o registro.
  if (!existente) throw new FalhaDeRegra("estado");
  return semMudanca(existente);
}

export async function listarTransferencias(
  identidade: Identidade,
  mes: string,
  transferencias: RepositorioTransferencias,
): Promise<Transferencia[]> {
  const { familiaId } = exigirAdulto(identidade);
  return transferencias.listar(familiaId, mes);
}

export async function cancelarTransferencia(
  identidade: Identidade,
  id: string,
  transferencias: RepositorioTransferencias,
): Promise<Mudanca<Transferencia>> {
  const { familiaId } = exigirAdulto(identidade);
  const atual = await transferencias.buscar(familiaId, id);
  if (!atual) throw new FalhaDeRegra("nao_encontrado");
  if (atual.canceladaEm !== null) return semMudanca(atual);

  const em = new Date().toISOString();
  const depois = { ...atual, canceladaEm: em };
  if (!(await transferencias.cancelar(familiaId, id, em))) {
    return semMudanca((await transferencias.buscar(familiaId, id)) ?? depois);
  }
  return { entidadeId: id, antes: atual, depois };
}
