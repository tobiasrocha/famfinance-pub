/** FFN-T02-CA-02 — o que ainda está só no aparelho, à parte dos totais. */
import { formatarReais } from "@famfinance/core";
import { useEffect, useState } from "react";

import { useOnline } from "../api";
import { diaMes } from "../rotas/lancamentos/acoes";
import { DespesaRapida } from "../rotas/lancar/DespesaRapida";
import { abrirFila, descartar, tentarDeNovo, useFila, type Despesa } from "../rotas/lancar/envio";

const resumo = ({ payload }: Despesa) =>
  `${formatarReais(payload.valorCentavos)} em ${diaMes(payload.vencimento)}` +
  (payload.descricao ? ` · ${payload.descricao}` : "");

const SELO = "rounded-full border border-border px-2 text-sm font-semibold";

export function FilaNoAparelho({ usuarioId }: { usuarioId: string }) {
  const online = useOnline();
  const { esperando, pendentes, recusadas, parada } = useFila();
  const [ajustando, setAjustando] = useState<Despesa>();

  useEffect(() => {
    void abrirFila(usuarioId);
  }, [usuarioId]);

  // Com internet e sem falha, o envio é imediato: não há o que mostrar.
  const aguardando = !online ? [...pendentes, ...esperando] : parada ? pendentes : [];
  const vazia = aguardando.length === 0 && recusadas.length === 0;

  const mensagem =
    aguardando.length === 0
      ? ""
      : parada === "sessao"
        ? "Entre de novo para enviar."
        : !online
          ? "Salvo no aparelho. Enviaremos quando houver internet."
          : aguardando.length === 1
            ? "1 despesa ainda não foi enviada."
            : `${aguardando.length} despesas ainda não foram enviadas.`;

  return (
    <>
      {!vazia && (
        <section
          aria-label="Guardado no aparelho"
          className="mb-4 rounded-md border border-border bg-surface p-3"
        >
          <div className={mensagem ? "flex flex-wrap items-center justify-between gap-2" : ""}>
            <p role="status">{mensagem}</p>
            {mensagem && parada === "sessao" && (
              <button type="button" className="botao" onClick={() => location.reload()}>
                Entrar de novo
              </button>
            )}
            {mensagem && parada === "falha" && online && (
              <button type="button" className="botao" onClick={tentarDeNovo}>
                Tentar de novo
              </button>
            )}
          </div>
          <ul role="list" className="divide-y divide-border">
            {aguardando.map((despesa) => (
              <li key={despesa.clientId} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="min-w-0 wrap-anywhere">{resumo(despesa)}</span>
                <span className={SELO}>Aguardando envio</span>
              </li>
            ))}
            {recusadas.map((despesa) => (
              <li key={despesa.clientId} className="py-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="min-w-0 wrap-anywhere">{resumo(despesa)}</span>
                  <span className={SELO}>Precisa de ajuste</span>
                </div>
                <p className="text-sm text-text-muted">
                  Não foi aceita. Confira a conta e a categoria.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="botao" onClick={() => setAjustando(despesa)}>
                    Ajustar
                  </button>
                  <button
                    type="button"
                    className="botao"
                    onClick={() => {
                      if (window.confirm("Descartar esta despesa?")) descartar(despesa.clientId);
                    }}
                  >
                    Descartar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {ajustando && <DespesaRapida inicial={ajustando} aoFechar={() => setAjustando(undefined)} />}
    </>
  );
}
