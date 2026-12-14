/** FFN-RF-005 — cria o parcelamento e todas as parcelas previstas, ou nada. */
import { FalhaDeRegra, gerarUlid } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import type { Lancamento, TipoLancamento } from "../domain/lancamento";
import { parcelar } from "../domain/parcelamento";

import type { ConsultaCategorias, ConsultaContas, RepositorioParcelamentos } from "./portas";

export interface NovoParcelamento {
  tipo: TipoLancamento;
  contaId: string;
  categoriaId: string;
  descricao?: string | undefined;
  totalCentavos: number;
  parcelas: number;
  primeiroVencimento: string;
}

export interface Parcelamento {
  id: string;
  lancamentos: Lancamento[];
}

export async function criarParcelamento(
  identidade: Identidade,
  id: string,
  dados: NovoParcelamento,
  deps: {
    parcelamentos: RepositorioParcelamentos;
    contas: ConsultaContas;
    categorias: ConsultaCategorias;
  },
): Promise<Mudanca<Parcelamento>> {
  const { familiaId, usuarioId } = exigirAdulto(identidade);
  const repetido = async (): Promise<Mudanca<Parcelamento> | undefined> => {
    const existentes = await deps.parcelamentos.parcelas(familiaId, id);
    if (existentes.length === 0) return undefined;
    const depois = { id, lancamentos: existentes };
    return { entidadeId: id, antes: null, depois, repetida: true };
  };
  const anterior = await repetido();
  if (anterior) return anterior;

  const conta = await deps.contas.buscar(familiaId, dados.contaId);
  const categoria = await deps.categorias.buscar(familiaId, dados.categoriaId);
  if (!conta || !categoria) throw new FalhaDeRegra("nao_encontrado");
  if (conta.arquivada) throw new FalhaDeRegra("conta_arquivada");
  if (categoria.arquivada) throw new FalhaDeRegra("categoria_arquivada");
  if (categoria.tipo !== dados.tipo) throw new FalhaDeRegra("tipo_categoria");
  // Cada parcela precisa valer ao menos um centavo.
  if (dados.totalCentavos < dados.parcelas) throw new FalhaDeRegra("regra");

  const descricao = dados.descricao || categoria.nome;
  const lancamentos: Lancamento[] = parcelar(
    dados.totalCentavos,
    dados.parcelas,
    dados.primeiroVencimento,
  ).map((parcela) => ({
    id: gerarUlid(),
    tipo: dados.tipo,
    estado: "previsto",
    contaId: dados.contaId,
    categoriaId: dados.categoriaId,
    descricao,
    jurosDescontoCentavos: 0,
    pagoEm: null,
    parcelamentoId: id,
    recorrenciaId: null,
    ...parcela,
  }));

  const criado = await deps.parcelamentos.criar(
    familiaId,
    {
      id,
      descricao,
      totalCentavos: dados.totalCentavos,
      parcelas: dados.parcelas,
      primeiroVencimento: dados.primeiroVencimento,
    },
    lancamentos,
    usuarioId,
    new Date().toISOString(),
  );
  if (criado) return { entidadeId: id, antes: null, depois: { id, lancamentos } };
  // Perdeu a corrida para o mesmo envio, ou o id é de fora da família.
  const corrida = await repetido();
  if (corrida) return corrida;
  throw new FalhaDeRegra("estado");
}
