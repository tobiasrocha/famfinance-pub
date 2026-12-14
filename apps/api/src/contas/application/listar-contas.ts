import { hojeEmSaoPaulo } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { comSaldo, type ContaComSaldo } from "../domain/conta";

import type { MovimentoPorConta, RepositorioContas } from "./repositorio-contas";
import type { RepositorioTransferencias } from "./repositorio-transferencias";

export async function listarContas(
  identidade: Identidade,
  incluirArquivadas: boolean,
  contas: RepositorioContas,
  movimentos: MovimentoPorConta,
  transferencias: RepositorioTransferencias,
): Promise<{ contas: ContaComSaldo[]; valorPoupadoMesCentavos: number }> {
  const { familiaId } = exigirAdulto(identidade);
  const lista = await contas.listar(familiaId, incluirArquivadas);
  const soma = await movimentos.somar(familiaId);
  return {
    contas: lista.map((conta) => comSaldo(conta, soma.get(conta.id))),
    valorPoupadoMesCentavos: await transferencias.poupado(familiaId, hojeEmSaoPaulo().slice(0, 7)),
  };
}
