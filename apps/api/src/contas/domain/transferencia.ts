/** FFN-RN-003 — transferência entre contas próprias: nem receita nem despesa. */
import type { TipoConta } from "./conta";

export type TipoTransferencia = "comum" | "aporte_reserva" | "resgate_reserva" | "pagamento_fatura";

export interface Transferencia {
  id: string;
  contaOrigemId: string;
  contaDestinoId: string;
  valorCentavos: number;
  data: string;
  tipo: TipoTransferencia;
  canceladaEm: string | null;
}

/** FFN-T07: onde o dinheiro é considerado poupado. */
const RESERVAS: readonly TipoConta[] = ["investimento", "cofrinho", "cofre_fisico"];

export function tipoDaTransferencia(origem: TipoConta, destino: TipoConta): TipoTransferencia {
  if (destino === "cartao") return "pagamento_fatura";
  const sai = RESERVAS.includes(origem);
  const entra = RESERVAS.includes(destino);
  if (sai === entra) return "comum";
  return entra ? "aporte_reserva" : "resgate_reserva";
}
