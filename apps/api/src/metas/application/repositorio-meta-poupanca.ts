/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioMetaPoupanca {
  /** `null` = sem meta. */
  ler(familiaId: string): Promise<number | null>;
  definir(familiaId: string, percentual: number | null): Promise<void>;
}
