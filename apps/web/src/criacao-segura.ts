/** Reenviar com a mesma chave só é seguro com os mesmos dados (FFN-ADR-011). */
import { useRef } from "react";

export const CONFIRA_ANTES =
  "A tentativa anterior pode ter sido salva. Para não duplicar, feche e confira a lista.";

export function useCriacaoSegura() {
  const semResposta = useRef<string | undefined>(undefined);

  return async (url: string, chave: string, corpo: object) => {
    const pedido = JSON.stringify([url, corpo]);
    if (semResposta.current !== undefined && semResposta.current !== pedido) return "conferir";
    const resposta = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": chave },
      body: JSON.stringify(corpo),
    }).catch(() => undefined);
    // Sem resposta, ou com erro no servidor, pode ter sido gravado.
    semResposta.current = resposta === undefined || resposta.status >= 500 ? pedido : undefined;
    return resposta;
  };
}
