/** Tipos da leitura de extratos (FFN-B-061). Domínio puro: sem rede, sem banco. */
export type Formato = "ofx" | "ofc" | "txt" | "csv";

export interface TransacaoExtrato {
  /** Data ISO `AAAA-MM-DD`. */
  data: string;
  /** Centavos inteiros com sinal: saída negativa, entrada positiva. */
  valorCentavos: number;
  descricao: string;
  documento: string | null;
  idBanco: string | null;
}

export interface ExtratoLido {
  /** Só os 4 últimos dígitos da conta; o número completo nunca sai do leitor. */
  finalConta: string | null;
  transacoes: TransacaoExtrato[];
}

export interface ErroDeLinha {
  /** Linha do arquivo (1 em diante); 0 quando o erro vale para o arquivo todo. */
  linha: number;
  /** Nunca repete o conteúdo da linha. */
  motivo: string;
}

export type ResultadoLeitura =
  { ok: true; extrato: ExtratoLido } | { ok: false; erros: ErroDeLinha[] };

export const ERRO_LAYOUT = "Não reconhecemos o layout. Confira o banco escolhido.";

/** Teto de erros devolvidos, para um arquivo hostil não inflar a resposta. */
export const MAX_ERROS = 100;

/** Teto de lançamentos por arquivo; acima disso o arquivo é recusado. */
export const MAX_TRANSACOES = 50_000;
export const ERRO_MUITOS_LANCAMENTOS = "Arquivo com mais de 50 mil lançamentos.";

/** Teto da descrição guardada, igual ao do lançamento manual. */
export const MAX_DESCRICAO = 200;
