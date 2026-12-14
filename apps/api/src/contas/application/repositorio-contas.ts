import type { Conta } from "../domain/conta";

/** Atendida pela API pública de `lancamentos`. */
export interface MovimentoPorConta {
  somar(familiaId: string): Promise<ReadonlyMap<string, number>>;
}

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioContas {
  listar(familiaId: string, incluirArquivadas: boolean): Promise<Conta[]>;
  buscar(familiaId: string, id: string): Promise<Conta | undefined>;
  /** `false` se o id já existe; nada é sobrescrito. */
  criar(familiaId: string, conta: Conta, criadoEm: string): Promise<boolean>;
  alterar(familiaId: string, conta: Conta): Promise<void>;
}
