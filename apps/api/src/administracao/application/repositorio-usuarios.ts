/** Porta de membros. Toda operação recebe a família (FFN-ADR-007). */
import type { Membro } from "../domain/membro";

export interface RepositorioUsuarios {
  listar(familiaId: string): Promise<Membro[]>;
  buscar(familiaId: string, id: string): Promise<Membro | undefined>;
  /** Devolve `false` se o e-mail já estiver cadastrado. */
  criar(familiaId: string, membro: Membro): Promise<boolean>;
  /** Grava só se o autor ainda for administrador ativo da família, numa única instrução. */
  atualizar(
    familiaId: string,
    autorId: string,
    membro: Membro,
  ): Promise<"atualizado" | "email_em_uso" | "autor_sem_permissao">;
}
