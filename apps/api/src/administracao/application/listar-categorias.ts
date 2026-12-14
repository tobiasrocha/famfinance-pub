/**
 * FFN-RF-025 — a lista padrão nasce na primeira consulta: atende a família que já
 * existia antes das categorias e as futuras, sem migration de dados.
 */
import { gerarUlid } from "@famfinance/core";

import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { categoriasPadrao, type Categoria } from "../domain/categoria";

import type { RepositorioCategorias } from "./repositorio-categorias";

export async function listarCategorias(
  identidade: Identidade,
  categorias: RepositorioCategorias,
): Promise<Categoria[]> {
  const { familiaId } = exigirAdulto(identidade);
  let lista = await categorias.listar(familiaId);
  if (lista.length === 0) {
    await categorias.criarSeVazia(familiaId, categoriasPadrao(gerarUlid));
    lista = await categorias.listar(familiaId);
  }
  // O SQLite ordenaria "Água" depois do Z.
  return lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
