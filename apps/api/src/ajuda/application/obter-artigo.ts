/** FFN-22-CA-01 — artigo de outro papel é tratado como inexistente. */
import type { Identidade } from "../../_plataforma/auth/identidade";
import { podeVer, type Artigo } from "../domain/artigo";

import type { LeitorConteudo } from "./portas";

export function obterArtigo(
  identidade: Identidade,
  slug: string,
  leitor: LeitorConteudo,
): Artigo | undefined {
  if (identidade.tipo !== "membro") return undefined;
  return leitor
    .artigos()
    .find((artigo) => artigo.slug === slug && podeVer(artigo, identidade.papel));
}
