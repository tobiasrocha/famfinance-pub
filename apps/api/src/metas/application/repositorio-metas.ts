import type { Meta } from "../domain/meta";

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioMetas {
  /** Só as ativas ou só as arquivadas. Com prazo primeiro (o mais próximo antes), sem prazo depois; empate pela criação. */
  listar(familiaId: string, arquivadas: boolean): Promise<Meta[]>;
  buscar(familiaId: string, id: string): Promise<Meta | undefined>;
  /** `ON CONFLICT(id) DO NOTHING`: nada é sobrescrito. `false` = o id já existia (nada inserido). */
  criar(familiaId: string, meta: Meta): Promise<boolean>;
  /** Atualiza só os campos enviados. `true` = a meta da família foi achada e atualizada. */
  atualizar(familiaId: string, id: string, campos: CamposDaMeta): Promise<boolean>;
}

export type CamposDaMeta = Partial<{
  nome: string;
  valorAlvoCentavos: number;
  prazo: string | null;
  contaReservaId: string;
  visivelFilhos: boolean;
  arquivadaEm: string | null;
}>;

/** Contas da família com o saldo (`criarConsultaReservas(d1).daFamilia`). */
export type ReservasDaFamilia = (
  familiaId: string,
) => Promise<
  ReadonlyMap<string, { nome: string; tipo: string; arquivada: boolean; saldoCentavos: number }>
>;
