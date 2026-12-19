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
}

export interface ArmazenamentoArquivos {
  guardar(chave: string, conteudo: Uint8Array): Promise<void>;
  apagar(chave: string): Promise<void>;
}

/** Atendida pela API pública de `contas`. */
export interface ConsultaContas {
  buscar(familiaId: string, id: string): Promise<{ arquivada: boolean } | undefined>;
}
