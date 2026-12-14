/** FFN-RF-031 — "Isso ajudou?". Devolve `false` se o papel não pode ver o artigo. */
import type { Identidade } from "../../_plataforma/auth/identidade";

import { obterArtigo } from "./obter-artigo";
import type { LeitorConteudo, RepositorioFeedback } from "./portas";

export async function registrarFeedback(
  identidade: Identidade,
  resposta: { slug: string; ajudou: boolean; comentario?: string | undefined },
  leitor: LeitorConteudo,
  repositorio: RepositorioFeedback,
): Promise<boolean> {
  if (identidade.tipo !== "membro") return false;
  if (obterArtigo(identidade, resposta.slug, leitor) === undefined) return false;

  await repositorio.registrar(identidade.familiaId, {
    slug: resposta.slug,
    papel: identidade.papel,
    ajudou: resposta.ajudou,
    comentario: resposta.comentario || null,
  });
  return true;
}
