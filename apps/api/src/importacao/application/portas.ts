/** Portas do módulo `importacao`; os adaptadores ficam em `adapters/` (FFN-ADR-007). */
import type { ImportacaoConsultada, ResumoImportacao } from "../domain/importacao";

export interface NovaImportacao extends ResumoImportacao {
  chaveR2: string;
  hashArquivo: string;
  criadaPor: string;
}

export interface RepositorioImportacoes {
  criar(familiaId: string, nova: NovaImportacao, agora: string): Promise<void>;
  buscar(familiaId: string, id: string): Promise<ImportacaoConsultada | undefined>;
  /** Importações criadas desde `desde` (ISO); `emAndamento` são as "recebida" ou "processando" entre elas. */
  contarRecentes(familiaId: string, desde: string): Promise<{ emAndamento: number; ultimas24h: number }>;
}

export interface ArmazenamentoArquivos {
  guardar(chave: string, conteudo: Uint8Array): Promise<void>;
  apagar(chave: string): Promise<void>;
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
}
