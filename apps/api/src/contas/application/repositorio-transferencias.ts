import type { Transferencia } from "../domain/transferencia";

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioTransferencias {
  buscar(familiaId: string, id: string): Promise<Transferencia | undefined>;
  /** As do mês (`AAAA-MM`), com as canceladas, da mais recente para a mais antiga. */
  listar(familiaId: string, mes: string): Promise<Transferencia[]>;
  /** `false` se o id já existe; nada é sobrescrito. */
  criar(familiaId: string, transferencia: Transferencia, criadoEm: string): Promise<boolean>;
  /** `false` se já estava cancelada. */
  cancelar(familiaId: string, id: string, em: string): Promise<boolean>;
  /** Aportes menos resgates do mês. */
  poupado(familiaId: string, mes: string): Promise<number>;
}
