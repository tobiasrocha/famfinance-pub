import type { Papel } from "../../_plataforma/auth/identidade";
import type { Artigo } from "../domain/artigo";

export interface LeitorConteudo {
  artigos(): readonly Artigo[];
}

/** Sem usuário: o feedback não identifica a pessoa (FFN-22, mini-RIPD). */
export interface Feedback {
  slug: string;
  papel: Papel;
  ajudou: boolean;
  comentario: string | null;
}

export interface RepositorioFeedback {
  registrar(familiaId: string, feedback: Feedback): Promise<void>;
}
