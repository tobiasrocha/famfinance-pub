/** FFN-RF-024 — membro da família (as regras de papel ficam em `_plataforma/auth`). */
import type { Papel } from "../../_plataforma/auth/identidade";

/** Papéis de um convite; administrador só por promoção de um membro (FFN-T10-CA-14). */
export type PapelDeConvite = Exclude<Papel, "administrador">;

export interface Membro {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
}
