/** FFN-RF-001 — edita ou arquiva; o tipo não muda depois de criado. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { comSaldo, type Banco, type Conta, type ContaComSaldo } from "../domain/conta";

import type { MovimentoPorConta, RepositorioContas } from "./repositorio-contas";

export interface AlteracaoDeConta {
  nome?: string | undefined;
  banco?: Banco | null | undefined;
  finalConta?: string | null | undefined;
  saldoInicialCentavos?: number | undefined;
  arquivada?: boolean | undefined;
}

export async function alterarConta(
  identidade: Identidade,
  id: string,
  alteracao: AlteracaoDeConta,
  contas: RepositorioContas,
  movimentos: MovimentoPorConta,
): Promise<Mudanca<ContaComSaldo>> {
  const { familiaId } = exigirAdulto(identidade);
  const atual = await contas.buscar(familiaId, id);
  if (atual === undefined) throw new FalhaDeRegra("nao_encontrado");

  const { arquivada } = alteracao;
  const nova: Conta = {
    ...atual,
    nome: alteracao.nome ?? atual.nome,
    // `null` apaga o campo; ausente mantém.
    banco: alteracao.banco === undefined ? atual.banco : alteracao.banco,
    finalConta: alteracao.finalConta === undefined ? atual.finalConta : alteracao.finalConta,
    saldoInicialCentavos: alteracao.saldoInicialCentavos ?? atual.saldoInicialCentavos,
    arquivadaEm:
      arquivada === undefined
        ? atual.arquivadaEm
        : arquivada
          ? (atual.arquivadaEm ?? new Date().toISOString())
          : null,
  };
  await contas.alterar(familiaId, nova);
  const movimento = (await movimentos.somar(familiaId)).get(id);
  return { entidadeId: id, antes: comSaldo(atual, movimento), depois: comSaldo(nova, movimento) };
}
