/** Portas do módulo `importacao`; os adaptadores ficam em `adapters/` (FFN-ADR-007). */
import type {
  ImportacaoConsultada,
  LinhaImportada,
  MensagemImportacao,
  ResumoImportacao,
} from "../domain/importacao";
import type { ErroDeLinha, Formato } from "../domain/transacao-extrato";

export interface NovaImportacao extends ResumoImportacao {
  chaveR2: string;
  hashArquivo: string;
  criadaPor: string;
}

export interface RepositorioImportacoes {
  /** Reserva a vaga do limite e grava num passo só; lança `FalhaDeRegra("limite")` se não couber. */
  criar(familiaId: string, nova: NovaImportacao, agora: string): Promise<void>;
  /** Desfaz o registro de uma importação que ainda não foi processada. */
  apagar(familiaId: string, id: string): Promise<void>;
  buscar(familiaId: string, id: string): Promise<ImportacaoConsultada | undefined>;
  /** Importações criadas desde `desde` (ISO); `emAndamento` são as "recebida" ou "processando" entre elas. */
  contarRecentes(familiaId: string, desde: string): Promise<{ emAndamento: number; ultimas24h: number }>;
}

export interface ArmazenamentoArquivos {
  guardar(chave: string, conteudo: Uint8Array): Promise<void>;
  apagar(chave: string): Promise<void>;
  /** `null` quando o objeto não existe. */
  ler(chave: string): Promise<Uint8Array | null>;
}

/** Lado do consumidor da fila (FFN-B-066); toda operação filtra por `familia_id` e `id`. */
export interface RepositorioProcessamentoImportacoes {
  /** Passa a "processando"; `undefined` se já terminou, deu erro ou não é da família. */
  reivindicar(
    familiaId: string,
    id: string,
  ): Promise<{ contaId: string; formato: Formato; chaveR2: string } | undefined>;
  /** Idempotente: transação já importada (mesma chave na família) é ignorada. */
  gravarTransacoes(
    familiaId: string,
    importacaoId: string,
    contaId: string,
    linhas: LinhaImportada[],
  ): Promise<void>;
  concluir(familiaId: string, id: string, total: number): Promise<void>;
  marcarErro(familiaId: string, id: string, erros: ErroDeLinha[]): Promise<void>;
}

export interface FilaImportacoes {
  enfileirar(mensagem: MensagemImportacao): Promise<void>;
}

/** Atendida pela API pública de `contas`. */
export interface ConsultaContas {
  buscar(familiaId: string, id: string): Promise<{ arquivada: boolean } | undefined>;
}

/** Rotina do Cron (FFN-B-067): varre todas as famílias de propósito, sem filtro por `familia_id`. */
export interface RepositorioRetencaoImportacoes {
  /** Importações com arquivo bruto guardado e `criada_em` anterior ao corte, as mais antigas primeiro. */
  listarComArquivoAntesDe(
    corte: string,
    limite: number,
  ): Promise<{ id: string; familiaId: string; chaveR2: string }[]>;
  /** Idempotente: só atua se a chave ainda estiver preenchida. */
  anularChave(familiaId: string, id: string): Promise<void>;
  /**
   * FFN-B-070: `recebida`/`processando` com `criada_em` anterior ao corte viram `erro` e perdem as
   * transações `nova`. Cross-família de propósito; idempotente. Devolve quantas encerrou.
   */
  encerrarPresas(corte: string): Promise<number>;
}
