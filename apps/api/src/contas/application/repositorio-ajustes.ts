import type { AjusteDeSaldo } from "../domain/ajuste";

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioAjustes {
  /** Quantos ajustes a conta já tem. */
  contar(familiaId: string, contaId: string): Promise<number>;
  buscar(familiaId: string, id: string): Promise<AjusteDeSaldo | undefined>;
  /**
   * Grava só se a conta ainda tem `ajustesLidos` ajustes (o rendimento foi calculado sobre o
   * saldo lido) e o id é novo; `false` caso contrário, sem gravar nada.
   */
  criar(
    familiaId: string,
    ajuste: AjusteDeSaldo,
    criadoPor: string,
    ajustesLidos: number,
  ): Promise<boolean>;
}
