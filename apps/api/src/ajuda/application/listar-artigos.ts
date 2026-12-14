/** FFN-22-CA-01 / FFN-T11-CA-02 — índice e busca, só com o que o papel pode ver. */
import type { Identidade } from "../../_plataforma/auth/identidade";
import { combina, podeVer } from "../domain/artigo";

import type { LeitorConteudo } from "./portas";

export function listarArtigos(identidade: Identidade, busca: string, leitor: LeitorConteudo) {
  if (identidade.tipo !== "membro") return [];
  return leitor
    .artigos()
    .filter((artigo) => podeVer(artigo, identidade.papel) && combina(artigo, busca))
    .map(({ slug, titulo, papeis, telas }) => ({ slug, titulo, papeis, telas }));
}
