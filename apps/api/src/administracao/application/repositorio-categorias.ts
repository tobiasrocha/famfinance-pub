import type { Categoria } from "../domain/categoria";

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioCategorias {
  listar(familiaId: string): Promise<Categoria[]>;
  /** Grava tudo de uma vez, só se a família ainda não tiver nenhuma categoria. */
  criarSeVazia(familiaId: string, categorias: Categoria[]): Promise<void>;
  /** `false` se o id já existe; nada é sobrescrito. */
  criar(familiaId: string, categoria: Categoria): Promise<boolean>;
  /** Grava nome e arquivamento; arquivar a mãe arquiva as filhas. */
  alterar(familiaId: string, categoria: Categoria): Promise<void>;
}
