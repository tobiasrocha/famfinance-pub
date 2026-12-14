/** Porta das flags. Toda operação recebe a família (FFN-ADR-007). */
import type { Flag, FlagGravada } from "../domain/flags";

export interface RepositorioFlags {
  listar(familiaId: string): Promise<FlagGravada[]>;
  gravar(familiaId: string, flag: Flag): Promise<void>;
}
