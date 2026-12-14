import type { Anexo } from "../domain/anexo";
import type { EstadoLancamento, Lancamento, TipoLancamento } from "../domain/lancamento";
import type { Recorrencia } from "../domain/recorrencia";

export interface Pagina {
  de?: string | undefined;
  ate?: string | undefined;
  /** O último item da página anterior. */
  depoisDe?: { vencimento: string; id: string } | undefined;
  limite: number;
  /** Trecho da descrição, sem diferenciar acentos nem maiúsculas. */
  q?: string | undefined;
  /** A categoria e as subcategorias dela. */
  categoriaId?: string | undefined;
  contaId?: string | undefined;
  valorMin?: number | undefined;
  valorMax?: number | undefined;
  estado?: EstadoLancamento | undefined;
  tipo?: TipoLancamento | undefined;
}

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioLancamentos {
  buscar(familiaId: string, id: string): Promise<Lancamento | undefined>;
  /** `false` se o id já existe; nada é sobrescrito. */
  criar(
    familiaId: string,
    lancamento: Lancamento,
    autorId: string,
    agora: string,
  ): Promise<boolean>;
  /** `false` se o estado já não for `estadoAnterior`: outra pessoa mexeu antes. */
  alterar(
    familiaId: string,
    lancamento: Lancamento,
    estadoAnterior: EstadoLancamento,
    agora: string,
  ): Promise<boolean>;
  /** Do vencimento mais recente para o mais antigo. */
  listar(familiaId: string, pagina: Pagina): Promise<Lancamento[]>;
}

export interface RepositorioParcelamentos {
  /** As parcelas, na ordem; vazio se o parcelamento não existe nesta família. */
  parcelas(familiaId: string, parcelamentoId: string): Promise<Lancamento[]>;
  /** Tudo ou nada. `false` se o id já existe. */
  criar(
    familiaId: string,
    parcelamento: {
      id: string;
      descricao: string;
      totalCentavos: number;
      parcelas: number;
      primeiroVencimento: string;
    },
    lancamentos: Lancamento[],
    autorId: string,
    agora: string,
  ): Promise<boolean>;
}

export type Previsto = Lancamento & { competencia: string; autorId: string };

export interface RepositorioRecorrencias {
  buscar(familiaId: string, id: string): Promise<Recorrencia | undefined>;
  listar(familiaId: string): Promise<Recorrencia[]>;
  /** As ocorrências já geradas, por vencimento. */
  previstos(familiaId: string, recorrenciaId: string): Promise<Lancamento[]>;
  /** Tudo ou nada. `false` se o id já existe. */
  criar(
    familiaId: string,
    recorrencia: Recorrencia,
    previstos: Previsto[],
    agora: string,
  ): Promise<boolean>;
  /** Ignora competências já geradas; devolve quantas criou. */
  gerar(familiaId: string, previstos: Previsto[], agora: string): Promise<number>;
  /** Grava `fim` e `ativa`; com `cancelarDepoisDe`, cancela os previstos posteriores. */
  alterar(
    familiaId: string,
    recorrencia: Recorrencia,
    cancelarDepoisDe: string | null,
    agora: string,
  ): Promise<void>;
  /** Único acesso sem `familia_id`: é como a rotina diária descobre as famílias. */
  familiasComAtivas(): Promise<string[]>;
}

export interface RepositorioAnexos {
  buscar(familiaId: string, id: string): Promise<{ anexo: Anexo; chave: string } | undefined>;
  doLancamentos(familiaId: string, lancamentoIds: string[]): Promise<Anexo[]>;
  /** `false` se o id já existe; nada é sobrescrito. */
  criar(familiaId: string, anexo: Anexo, chave: string, agora: string): Promise<boolean>;
  excluir(familiaId: string, id: string): Promise<void>;
}

export interface ArmazenamentoArquivos {
  guardar(chave: string, conteudo: Uint8Array, tipoMime: string): Promise<void>;
  abrir(chave: string): Promise<ReadableStream | undefined>;
  apagar(chave: string): Promise<void>;
}

/** Atendidas pelas APIs públicas de `contas` e `administracao`. */
export interface ConsultaContas {
  buscar(familiaId: string, id: string): Promise<{ arquivada: boolean } | undefined>;
}

/** Leitura em lote, para a rotina diária. */
export interface ContasPorId {
  porId(familiaId: string): Promise<Map<string, { arquivada: boolean }>>;
}

export interface CategoriasPorId {
  porId(familiaId: string): Promise<Map<string, { tipo: TipoLancamento; arquivada: boolean }>>;
}

export interface ConsultaCategorias {
  buscar(
    familiaId: string,
    id: string,
  ): Promise<{ nome: string; tipo: TipoLancamento; arquivada: boolean } | undefined>;
}
