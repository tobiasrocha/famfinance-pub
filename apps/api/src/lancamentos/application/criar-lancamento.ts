/** FFN-RF-002 — cria previsto ou, com data de pagamento, já pago. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import type { Lancamento, TipoLancamento } from "../domain/lancamento";

import type { ConsultaCategorias, ConsultaContas, RepositorioLancamentos } from "./portas";

export interface NovoLancamento {
  tipo: TipoLancamento;
  contaId: string;
  categoriaId: string;
  descricao?: string | undefined;
  valorCentavos: number;
  vencimento: string;
  pagoEm?: string | undefined;
}

export interface Dependencias {
  lancamentos: RepositorioLancamentos;
  contas: ConsultaContas;
  categorias: ConsultaCategorias;
}

export async function criarLancamento(
  identidade: Identidade,
  id: string,
  dados: NovoLancamento,
  { lancamentos, contas, categorias }: Dependencias,
): Promise<Mudanca<Lancamento>> {
  const { familiaId, usuarioId } = exigirAdulto(identidade);
  // Reenvio vem antes das regras: o que já foi aceito continua aceito (FFN-ADR-011).
  const repetido = async (): Promise<Mudanca<Lancamento> | undefined> => {
    const existente = await lancamentos.buscar(familiaId, id);
    return existente && { entidadeId: id, antes: null, depois: existente, repetida: true };
  };
  const anterior = await repetido();
  if (anterior) return anterior;

  const conta = await contas.buscar(familiaId, dados.contaId);
  const categoria = await categorias.buscar(familiaId, dados.categoriaId);
  if (!conta || !categoria) throw new FalhaDeRegra("nao_encontrado");
  if (conta.arquivada) throw new FalhaDeRegra("conta_arquivada");
  if (categoria.arquivada) throw new FalhaDeRegra("categoria_arquivada");
  if (categoria.tipo !== dados.tipo) throw new FalhaDeRegra("tipo_categoria");

  const lancamento: Lancamento = {
    id,
    tipo: dados.tipo,
    estado: dados.pagoEm === undefined ? "previsto" : "pago",
    contaId: dados.contaId,
    categoriaId: dados.categoriaId,
    descricao: dados.descricao || categoria.nome,
    valorCentavos: dados.valorCentavos,
    jurosDescontoCentavos: 0,
    vencimento: dados.vencimento,
    pagoEm: dados.pagoEm ?? null,
    parcelamentoId: null,
    parcelaNumero: null,
    recorrenciaId: null,
  };
  if (await lancamentos.criar(familiaId, lancamento, usuarioId, new Date().toISOString())) {
    return { entidadeId: id, antes: null, depois: lancamento };
  }
  // Perdeu a corrida para o mesmo envio, ou o id é de fora da família.
  const corrida = await repetido();
  if (corrida) return corrida;
  throw new FalhaDeRegra("estado");
}
