/** FFN-RF-018 — atualizar o saldo de uma reserva, registrando o rendimento como ajuste. */
import { FalhaDeRegra, hojeEmSaoPaulo } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { TIPOS_RESERVA, type AjusteDeSaldo } from "../domain/ajuste";
import { comSaldo } from "../domain/conta";

import type { MovimentoPorConta, RepositorioContas } from "./repositorio-contas";
import type { RepositorioAjustes } from "./repositorio-ajustes";

const semMudanca = (atual: AjusteDeSaldo): Mudanca<AjusteDeSaldo> => ({
  entidadeId: atual.id,
  antes: null,
  depois: atual,
  repetida: true,
});

export async function ajustarSaldo(
  identidade: Identidade,
  id: string,
  contaId: string,
  dados: { novoSaldoCentavos: number; data: string },
  contas: RepositorioContas,
  movimentos: MovimentoPorConta,
  ajustes: RepositorioAjustes,
): Promise<Mudanca<AjusteDeSaldo>> {
  const { familiaId, usuarioId } = exigirAdulto(identidade);
  const anterior = await ajustes.buscar(familiaId, id);
  if (anterior) {
    if (anterior.contaId !== contaId) throw new FalhaDeRegra("estado");
    return semMudanca(anterior);
  }

  const conta = await contas.buscar(familiaId, contaId);
  if (!conta) throw new FalhaDeRegra("nao_encontrado");
  if (conta.arquivadaEm !== null) throw new FalhaDeRegra("conta_arquivada");
  if (!TIPOS_RESERVA.includes(conta.tipo)) throw new FalhaDeRegra("regra");
  if (dados.novoSaldoCentavos < 0 || dados.data > hojeEmSaoPaulo()) throw new FalhaDeRegra("regra");

  // A contagem é lida antes do saldo: ajuste que entrar depois derruba a gravação (409).
  const ajustesLidos = await ajustes.contar(familiaId, contaId);
  const soma = await movimentos.somar(familiaId);
  const atual = comSaldo(conta, soma.get(contaId)).saldoCentavos;
  if (dados.novoSaldoCentavos === atual) throw new FalhaDeRegra("regra");

  const ajuste: AjusteDeSaldo = {
    id,
    contaId,
    data: dados.data,
    novoSaldoCentavos: dados.novoSaldoCentavos,
    rendimentoCentavos: dados.novoSaldoCentavos - atual,
  };
  if (await ajustes.criar(familiaId, ajuste, usuarioId, ajustesLidos)) {
    return { entidadeId: id, antes: null, depois: ajuste };
  }
  const existente = await ajustes.buscar(familiaId, id);
  // Id usado fora desta família ou saldo que mudou: o cliente confere e tenta de novo.
  if (!existente) throw new FalhaDeRegra("estado");
  return semMudanca(existente);
}
