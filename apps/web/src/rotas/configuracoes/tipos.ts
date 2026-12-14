/** Formato de `GET /api/v1/membros`. */
export const PAPEIS = {
  administrador: "Administrador",
  adulto: "Adulto",
  filho: "Filho",
} as const;

export type Papel = keyof typeof PAPEIS;

export interface Membro {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
}
