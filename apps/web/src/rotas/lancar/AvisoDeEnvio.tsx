/** FFN-T02 — "Desfazer" por 5 s, em qualquer tela. */
import { formatarReais } from "@famfinance/core";

import { desfazer, useFila } from "./envio";

export function AvisoDeEnvio() {
  const { esperando, desfeita } = useFila();
  const ultima = esperando.at(-1);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-32 mx-auto max-w-md p-2 tablet:bottom-0"
    >
      {ultima && (
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-3 shadow-md">
          <p>Despesa de {formatarReais(ultima.payload.valorCentavos)} salva.</p>
          <button type="button" className="botao" onClick={() => desfazer(ultima.clientId)}>
            Desfazer
          </button>
        </div>
      )}
      {!ultima && desfeita && <p className="sr-only">Despesa desfeita.</p>}
    </div>
  );
}
