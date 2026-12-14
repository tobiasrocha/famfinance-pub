/** FFN-RF-006 — criar, listar, encerrar e gerar contas que se repetem. */
import { FalhaDeRegra, gerarUlid, mesesDepois } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import type { Lancamento, TipoLancamento } from "../domain/lancamento";
import { ocorrencias, type Recorrencia } from "../domain/recorrencia";

import type {
  CategoriasPorId,
  ConsultaCategorias,
  ConsultaContas,
  ContasPorId,
  Previsto,
  RepositorioRecorrencias,
} from "./portas";

export interface NovaRecorrencia {
  contaId: string;
  categoriaId: string;
  descricao?: string | undefined;
  valorCentavos: number;
  diaDoMes: number;
  inicio: string;
  fim?: string | undefined;
}

export interface RecorrenciaCriada {
  id: string;
  lancamentos: Lancamento[];
}

interface Dependencias {
  recorrencias: RepositorioRecorrencias;
  contas: ConsultaContas;
  categorias: ConsultaCategorias;
}

function previstos(
  regra: Recorrencia,
  tipo: TipoLancamento,
  desde: string,
  hoje: string,
): Previsto[] {
  return ocorrencias(regra, desde, hoje).map((ocorrencia) => ({
    id: gerarUlid(),
    tipo,
    estado: "previsto",
    contaId: regra.contaId,
    categoriaId: regra.categoriaId,
    descricao: regra.descricao,
    valorCentavos: regra.valorCentavos,
    jurosDescontoCentavos: 0,
    pagoEm: null,
    parcelamentoId: null,
    parcelaNumero: null,
    recorrenciaId: regra.id,
    autorId: regra.criadoPor,
    ...ocorrencia,
  }));
}

export async function criarRecorrencia(
  identidade: Identidade,
  id: string,
  dados: NovaRecorrencia,
  hoje: string,
  { recorrencias, contas, categorias }: Dependencias,
): Promise<Mudanca<RecorrenciaCriada>> {
  const { familiaId, usuarioId } = exigirAdulto(identidade);
  const repetida = async (): Promise<Mudanca<RecorrenciaCriada> | undefined> => {
    if (!(await recorrencias.buscar(familiaId, id))) return undefined;
    const lancamentos = await recorrencias.previstos(familiaId, id);
    return { entidadeId: id, antes: null, depois: { id, lancamentos }, repetida: true };
  };
  const anterior = await repetida();
  if (anterior) return anterior;

  const conta = await contas.buscar(familiaId, dados.contaId);
  const categoria = await categorias.buscar(familiaId, dados.categoriaId);
  if (!conta || !categoria) throw new FalhaDeRegra("nao_encontrado");
  if (conta.arquivada) throw new FalhaDeRegra("conta_arquivada");
  if (categoria.arquivada) throw new FalhaDeRegra("categoria_arquivada");
  const fim = dados.fim ?? null;
  // Até um ano para trás: um início digitado errado não enche a lista de atrasados.
  if (dados.inicio < mesesDepois(hoje, -12) || (fim !== null && fim < dados.inicio)) {
    throw new FalhaDeRegra("regra");
  }

  const regra: Recorrencia = {
    id,
    descricao: dados.descricao || categoria.nome,
    valorCentavos: dados.valorCentavos,
    contaId: dados.contaId,
    categoriaId: dados.categoriaId,
    diaDoMes: dados.diaDoMes,
    inicio: dados.inicio,
    fim,
    ativa: true,
    criadoPor: usuarioId,
  };
  const gerados = previstos(regra, categoria.tipo, regra.inicio, hoje);
  if (await recorrencias.criar(familiaId, regra, gerados, new Date().toISOString())) {
    const lancamentos = await recorrencias.previstos(familiaId, id);
    return { entidadeId: id, antes: null, depois: { id, lancamentos } };
  }
  // Perdeu a corrida para o mesmo envio, ou o id é de fora da família.
  const corrida = await repetida();
  if (corrida) return corrida;
  throw new FalhaDeRegra("estado");
}

export async function listarRecorrencias(
  identidade: Identidade,
  recorrencias: RepositorioRecorrencias,
): Promise<Recorrencia[]> {
  const { familiaId } = exigirAdulto(identidade);
  return recorrencias.listar(familiaId);
}

/** Encerra, muda a data final ou reativa. O que foi cancelado não volta sozinho. */
export async function alterarRecorrencia(
  identidade: Identidade,
  id: string,
  mudancas: { fim?: string | undefined; ativa?: boolean | undefined },
  hoje: string,
  recorrencias: RepositorioRecorrencias,
): Promise<Mudanca<Recorrencia>> {
  const { familiaId } = exigirAdulto(identidade);
  const antes = await recorrencias.buscar(familiaId, id);
  if (!antes) throw new FalhaDeRegra("nao_encontrado");
  const depois: Recorrencia = {
    ...antes,
    fim: mudancas.fim ?? antes.fim,
    ativa: mudancas.ativa ?? antes.ativa,
  };
  if (depois.fim !== null && depois.fim < depois.inicio) throw new FalhaDeRegra("regra");
  if (depois.fim === antes.fim && depois.ativa === antes.ativa) {
    return { entidadeId: id, antes: null, depois, repetida: true };
  }

  // Só o futuro é cancelado: o que já venceu continua devido.
  let cancelarDepoisDe: string | null = null;
  if (!depois.ativa) cancelarDepoisDe = hoje;
  else if (depois.fim !== null) cancelarDepoisDe = depois.fim > hoje ? depois.fim : hoje;
  await recorrencias.alterar(familiaId, depois, cancelarDepoisDe, new Date().toISOString());
  return { entidadeId: id, antes, depois };
}

/**
 * Rotina diária: sem pessoa, por isso sem papel. Opera uma família por vez e refaz o mês
 * anterior, para recuperar dias perdidos.
 */
export async function gerarPrevistos(
  hoje: string,
  {
    recorrencias,
    contas,
    categorias,
  }: { recorrencias: RepositorioRecorrencias; contas: ContasPorId; categorias: CategoriasPorId },
): Promise<{ familias: number; criados: number }> {
  const desde = `${mesesDepois(hoje, -1).slice(0, 7)}-01`;
  const familias = await recorrencias.familiasComAtivas();
  let criados = 0;
  for (const familiaId of familias) {
    const novos: Previsto[] = [];
    // Número fixo de consultas, não importa quantas regras (D1: 50 por invocação).
    const [regras, dasContas, dasCategorias] = await Promise.all([
      recorrencias.listar(familiaId),
      contas.porId(familiaId),
      categorias.porId(familiaId),
    ]);
    for (const regra of regras) {
      if (!regra.ativa) continue;
      const conta = dasContas.get(regra.contaId);
      const categoria = dasCategorias.get(regra.categoriaId);
      if (!conta || !categoria || conta.arquivada || categoria.arquivada) continue;
      novos.push(...previstos(regra, categoria.tipo, desde, hoje));
    }
    if (novos.length > 0) {
      criados += await recorrencias.gerar(familiaId, novos, new Date().toISOString());
    }
  }
  return { familias: familias.length, criados };
}
