/** FFN-RF-025 — o administrador cria, renomeia, arquiva e reativa categorias. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdministrador, type Identidade } from "../../_plataforma/auth/identidade";
import { mesmoNome, type Categoria, type TipoCategoria } from "../domain/categoria";

import type { RepositorioCategorias } from "./repositorio-categorias";

export async function criarCategoria(
  identidade: Identidade,
  id: string,
  dados: { nome: string; tipo: TipoCategoria; paiId?: string | undefined },
  categorias: RepositorioCategorias,
): Promise<Mudanca<Categoria>> {
  const { familiaId } = exigirAdministrador(identidade);
  const lista = await categorias.listar(familiaId);
  const existente = lista.find((c) => c.id === id);
  if (existente) return { entidadeId: id, antes: null, depois: existente, repetida: true };

  const paiId = dados.paiId ?? null;
  if (paiId !== null) {
    const mae = lista.find((c) => c.id === paiId);
    if (!mae) throw new FalhaDeRegra("nao_encontrado");
    // Só dois níveis.
    if (mae.paiId !== null) throw new FalhaDeRegra("regra");
    if (mae.arquivadaEm !== null) throw new FalhaDeRegra("categoria_arquivada");
    if (mae.tipo !== dados.tipo) throw new FalhaDeRegra("tipo_categoria");
  }
  const categoria: Categoria = { id, nome: dados.nome, tipo: dados.tipo, paiId, arquivadaEm: null };
  if (lista.some((outra) => mesmoNome(outra, categoria))) throw new FalhaDeRegra("nome_em_uso");
  // `false`: o id é de fora desta família.
  if (!(await categorias.criar(familiaId, categoria))) throw new FalhaDeRegra("estado");
  return { entidadeId: id, antes: null, depois: categoria };
}

export async function alterarCategoria(
  identidade: Identidade,
  id: string,
  mudancas: { nome?: string | undefined; arquivada?: boolean | undefined },
  categorias: RepositorioCategorias,
): Promise<Mudanca<Categoria & { filhasArquivadas?: string[] }>> {
  const { familiaId } = exigirAdministrador(identidade);
  const lista = await categorias.listar(familiaId);
  const antes = lista.find((c) => c.id === id);
  if (!antes) throw new FalhaDeRegra("nao_encontrado");

  let { arquivadaEm } = antes;
  if (mudancas.arquivada === true) arquivadaEm ??= new Date().toISOString();
  if (mudancas.arquivada === false) arquivadaEm = null;
  const depois: Categoria = { ...antes, nome: mudancas.nome ?? antes.nome, arquivadaEm };
  if (depois.nome === antes.nome && depois.arquivadaEm === antes.arquivadaEm) {
    return { entidadeId: id, antes: null, depois, repetida: true };
  }
  if (lista.some((outra) => outra.id !== id && mesmoNome(outra, depois))) {
    throw new FalhaDeRegra("nome_em_uso");
  }
  // A filha não volta enquanto a mãe estiver arquivada.
  const mae = lista.find((c) => c.id === antes.paiId);
  if (mudancas.arquivada === false && mae && mae.arquivadaEm !== null) {
    throw new FalhaDeRegra("categoria_arquivada");
  }
  const filhasArquivadas = lista
    .filter((c) => mudancas.arquivada === true && c.paiId === id && c.arquivadaEm === null)
    .map((c) => c.id);
  await categorias.alterar(familiaId, depois);
  return {
    entidadeId: id,
    antes,
    depois: { ...depois, ...(filhasArquivadas.length > 0 && { filhasArquivadas }) },
  };
}
