/** FFN-T06 — metas ligadas às reservas, com o progresso calculado pelo servidor (FFN-B-028). */
import { formatarReais } from "@famfinance/core";
import { useState } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { useAtalho } from "../../navegacao";

import { FormularioMeta } from "./FormularioMeta";

interface Meta {
  id: string;
  nome: string;
  contaNome: string;
  contaArquivada: boolean;
  valorAlvoCentavos: number;
  prazo: string | null;
  saldoCentavos: number;
  progressoPercentual: number;
  atingida: boolean;
  visivelFilhos: boolean;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const textoDoPrazo = (prazo: string | null) => {
  if (prazo === null) return "sem prazo";
  const [ano, mes] = prazo.split("-");
  return `até ${MESES[Number(mes) - 1] ?? mes}/${ano}`;
};

export function SecaoMetas() {
  const online = useOnline();
  const [revisao, setRevisao] = useState(0);
  const [criando, setCriando] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const metas = useConsulta<{ metas: Meta[] }>("/api/v1/metas", revisao);

  async function alterarVisibilidade(meta: Meta, visivelFilhos: boolean) {
    const resposta = await fetch(`/api/v1/metas/${meta.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ visivelFilhos }),
    }).catch(() => undefined);
    if (resposta?.ok) {
      setRevisao((n) => n + 1);
      anunciar(visivelFilhos ? "Meta visível aos filhos." : "Meta oculta dos filhos.");
    } else if (resposta?.status === 404) {
      setRevisao((n) => n + 1);
      anunciar("Essa meta não existe mais. Confira a lista.");
    } else anunciar("Não conseguimos salvar. Tente de novo.");
  }

  const abrir = () => {
    if (online && metas.estado === "ok") setCriando(true);
  };
  useAtalho("m", abrir);

  /** Esvazia antes: o mesmo texto de novo não seria anunciado pelo leitor de tela. */
  const anunciar = (texto: string) => {
    setMensagem("");
    setTimeout(() => setMensagem(texto), 50);
  };

  // A página do orçamento já diz que a área é só para adultos.
  if (metas.estado === "falha" && metas.status === 403) return null;

  const botao = (
    <button
      type="button"
      className="botao"
      disabled={!online || metas.estado !== "ok"}
      onClick={abrir}
    >
      Nova meta
    </button>
  );

  return (
    <section aria-labelledby="titulo-metas" className="mt-6 min-w-0 tablet:mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-metas" className="text-2xl">
          Metas
        </h2>
        {/* Sempre no cabeçalho: com a primeira meta o botão do estado vazio sumiria e o diálogo
            não teria para onde devolver o foco (WCAG 2.4.3). */}
        {botao}
      </div>
      <p role="status" className={mensagem ? "mt-3 text-success" : "sr-only"}>
        {mensagem}
      </p>

      {metas.estado === "carregando" && <Carregando />}
      {metas.estado === "falha" && (
        <Aviso alerta>
          <p>Não conseguimos carregar as metas.</p>
          <button type="button" className="botao mt-2" onClick={() => setRevisao((n) => n + 1)}>
            Tentar de novo
          </button>
        </Aviso>
      )}
      {metas.estado === "ok" && metas.dados.metas.length === 0 && (
        <Aviso>
          <p>Crie sua primeira meta</p>
          <p className="mt-1 text-text-muted">
            Ligue uma meta a uma conta de reserva e acompanhe o progresso.
          </p>
        </Aviso>
      )}
      {metas.estado === "ok" && metas.dados.metas.length > 0 && (
        <ul className="mt-4 grid gap-3">
          {metas.dados.metas.map((meta) => (
            <li key={meta.id} className="min-w-0 rounded-md border border-border bg-surface p-3">
              <p className="wrap-break-word font-medium">{meta.nome}</p>
              <p className="text-sm text-text-muted">
                {meta.contaNome}
                {meta.contaArquivada && " (conta arquivada)"} · {textoDoPrazo(meta.prazo)}
              </p>
              <p className="mt-1">
                {formatarReais(meta.saldoCentavos)} de {formatarReais(meta.valorAlvoCentavos)} (
                {meta.progressoPercentual}%)
              </p>
              <div
                role="progressbar"
                aria-label={`Progresso de ${meta.nome}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={meta.progressoPercentual}
                aria-valuetext={`${meta.progressoPercentual}%`}
                className="mt-1 h-3 overflow-hidden rounded-full bg-border/30"
              >
                <div
                  className={`h-full ${meta.atingida ? "bg-success" : "bg-primary"}`}
                  style={{ width: `${meta.progressoPercentual}%` }}
                />
              </div>
              <label className="mt-2 flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={meta.visivelFilhos}
                  disabled={!online}
                  onChange={(e) => void alterarVisibilidade(meta, e.target.checked)}
                />
                Visível aos filhos
              </label>
              {meta.visivelFilhos && (
                <p className="text-sm text-text-muted">
                  <span aria-hidden="true">◉ </span>visível aos filhos
                </p>
              )}
              {meta.atingida && (
                <p className="mt-1 font-medium text-success">
                  <span aria-hidden="true">✓ </span>meta atingida
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {criando && (
        <FormularioMeta
          aoFechar={() => setCriando(false)}
          aoSalvar={() => {
            setCriando(false);
            setRevisao((n) => n + 1);
            anunciar("Meta criada.");
          }}
        />
      )}
    </section>
  );
}
