/** FFN-RF-002 — lançamento. Só o que está pago (ou conciliado) mexe no saldo. */
export type TipoLancamento = "despesa" | "receita";
export type EstadoLancamento = "previsto" | "pago" | "conciliado" | "cancelado";

export interface Lancamento {
  id: string;
  tipo: TipoLancamento;
  estado: EstadoLancamento;
  contaId: string;
  categoriaId: string | null;
  descricao: string;
  valorCentavos: number;
  jurosDescontoCentavos: number;
  vencimento: string;
  pagoEm: string | null;
  parcelamentoId: string | null;
  parcelaNumero: number | null;
  recorrenciaId: string | null;
}

/** Minúsculas e sem acentos: o SQLite não sabe comparar assim (D-07). */
export const paraBusca = (texto: string): string =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
