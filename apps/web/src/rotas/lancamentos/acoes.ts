/** Mudanças num lançamento que já existe. Repetir é seguro: a API confere o estado. */
import { formatarReais } from "@famfinance/core";

import type { Lancamento } from "./tipos";

export type Resposta = { lancamento: Lancamento } | { erro: string; mudou?: true };

export async function pedir(
  id: string,
  metodo: "PATCH" | "POST" | "DELETE",
  corpo?: Record<string, unknown>,
): Promise<Resposta> {
  const url = `/api/v1/lancamentos/${id}${metodo === "PATCH" ? "" : "/pagamento"}`;
  const resposta = await fetch(url, {
    method: metodo,
    ...(corpo && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    }),
  }).catch(() => undefined);
  if (resposta?.ok) return { lancamento: (await resposta.json()) as Lancamento };
  if (resposta?.status === 409) {
    return { erro: "Este lançamento mudou em outro lugar. Confira a lista.", mudou: true };
  }
  return { erro: "Não conseguimos salvar. Confira a internet e tente de novo." };
}

export const diaMes = (data: string) => `${data.slice(8)}/${data.slice(5, 7)}`;

/** Valor como digitado nos campos: "1.200,00". */
export const paraCampo = (centavos: number) => formatarReais(centavos).replace("R$", "").trim();

export const rotuloPagar = (item: Lancamento) =>
  item.tipo === "despesa" ? "Marcar como pago" : "Marcar como recebido";
