/** FFN-RF-018 — ajuste de saldo de uma reserva; o rendimento é a diferença para o saldo anterior. */
import type { TipoConta } from "./conta";

export const TIPOS_RESERVA: readonly TipoConta[] = ["investimento", "cofrinho", "cofre_fisico"];

export interface AjusteDeSaldo {
  id: string;
  contaId: string;
  data: string;
  novoSaldoCentavos: number;
  rendimentoCentavos: number;
}
