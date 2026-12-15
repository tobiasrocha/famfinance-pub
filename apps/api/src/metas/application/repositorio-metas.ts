import type { Meta } from "../domain/meta";

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioMetas {
  /** Com prazo primeiro (o mais próximo antes), sem prazo depois; empate pela criação. */
  listar(familiaId: string): Promise<Meta[]>;
  buscar(familiaId: string, id: string): Promise<Meta | undefined>;
  /** `ON CONFLICT(id) DO NOTHING`: nada é sobrescrito. `false` = o id já existia (nada inserido). */
  criar(familiaId: string, meta: Meta): Promise<boolean>;
  /** `true` = a meta da família foi achada e atualizada. */
  alterarVisibilidade(familiaId: string, id: string, visivelFilhos: boolean): Promise<boolean>;
}

/** Contas da família com o saldo (`criarConsultaReservas(d1).daFamilia`). */
export type ReservasDaFamilia = (
  familiaId: string,
) => Promise<
  ReadonlyMap<string, { nome: string; tipo: string; arquivada: boolean; saldoCentavos: number }>
>;
