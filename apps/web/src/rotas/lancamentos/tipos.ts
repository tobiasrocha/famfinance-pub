/** Formatos de `GET /api/v1/lancamentos`, das listas de apoio e o mês da tela. */
export type Tipo = "despesa" | "receita";

export interface Anexo {
  id: string;
  tipoMime: string;
  tamanhoBytes: number;
}

export interface Lancamento {
  id: string;
  tipo: Tipo;
  estado: "previsto" | "pago" | "conciliado" | "cancelado";
  contaId: string;
  categoriaId: string | null;
  descricao: string;
  valorCentavos: number;
  vencimento: string;
  pagoEm: string | null;
  jurosDescontoCentavos: number;
  /** Presente quando veio de uma conta que se repete. */
  recorrenciaId?: string | null;
  /** Só a lista traz; as respostas de alteração não. */
  anexos?: Anexo[];
}

export interface PaginaDeLancamentos {
  itens: Lancamento[];
  proximoCursor: string | null;
}

export interface OpcaoConta {
  id: string;
  nome: string;
  arquivadaEm: string | null;
}

export interface OpcaoCategoria {
  id: string;
  nome: string;
  tipo: Tipo;
  paiId: string | null;
  arquivadaEm: string | null;
}

/** `2026-12` mais ou menos alguns meses. */
export function somarMeses(mes: string, quantos: number): string {
  const [ano = 0, numero = 1] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, numero - 1 + quantos, 1)).toISOString().slice(0, 7);
}

export function periodoDoMes(mes: string): string {
  const [ano = 0, numero = 1] = mes.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  return `de=${mes}-01&ate=${mes}-${ultimoDia}`;
}

const NOME_DO_MES = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function nomeDoMes(mes: string): string {
  const nome = NOME_DO_MES.format(new Date(`${mes}-01T00:00:00Z`));
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}
