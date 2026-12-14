/** FFN-T07-CA-01 — cadastra uma conta; repetir a mesma chave devolve a que já existe. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { comSaldo, type Banco, type ContaComSaldo, type TipoConta } from "../domain/conta";

import type { MovimentoPorConta, RepositorioContas } from "./repositorio-contas";

export interface NovaConta {
  nome: string;
  tipo: TipoConta;
  banco?: Banco | null | undefined;
  finalConta?: string | null | undefined;
  saldoInicialCentavos: number;
}

export async function cadastrarConta(
  identidade: Identidade,
  id: string,
  dados: NovaConta,
  contas: RepositorioContas,
  movimentos: MovimentoPorConta,
): Promise<Mudanca<ContaComSaldo>> {
  const { familiaId } = exigirAdulto(identidade);
  const conta = {
    id,
    nome: dados.nome,
    tipo: dados.tipo,
    banco: dados.banco ?? null,
    finalConta: dados.finalConta ?? null,
    saldoInicialCentavos: dados.saldoInicialCentavos,
    arquivadaEm: null,
  };
  if (await contas.criar(familiaId, conta, new Date().toISOString())) {
    return { entidadeId: id, antes: null, depois: comSaldo(conta) };
  }
  const existente = await contas.buscar(familiaId, id);
  // Id usado fora desta família: não revela nada sobre o registro.
  if (existente === undefined) throw new FalhaDeRegra("estado");
  const soma = await movimentos.somar(familiaId);
  const depois = comSaldo(existente, soma.get(id));
  return { entidadeId: id, antes: null, depois, repetida: true };
}
