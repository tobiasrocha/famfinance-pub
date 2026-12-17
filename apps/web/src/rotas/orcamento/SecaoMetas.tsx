/** FFN-T06 — metas ligadas às reservas, com o progresso calculado pelo servidor (FFN-B-028); editar e arquivar (FFN-B-058). */
import { formatarReais } from "@famfinance/core";
import { useEffect, useRef, useState } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { Link, useAtalho } from "../../navegacao";

import { FormularioMeta } from "./FormularioMeta";
import { MetaPoupanca } from "./MetaPoupanca";

interface Meta {
  id: string;
  nome: string;
  contaReservaId: string;
  contaNome: string;
  contaArquivada: boolean;
  valorAlvoCentavos: number;
  prazo: string | null;
  saldoCentavos: number;
  progressoPercentual: number;
  atingida: boolean;
  visivelFilhos: boolean;
  arquivada: boolean;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const textoDoPrazo = (prazo: string | null) => {
  if (prazo === null) return "sem prazo";
  const [ano, mes] = prazo.split("-");
  return `até ${MESES[Number(mes) - 1] ?? mes}/${ano}`;
};

type Aba = "ativas" | "arquivadas";

const MENSAGENS_DE_FALHA: Record<number, string> = {
  403: "Você não tem permissão para alterar metas.",
  404: "Essa meta não existe mais. Confira a lista.",
};

export function SecaoMetas() {
  const online = useOnline();
  const [revisao, setRevisao] = useState(0);
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState<Meta>();
  const [aba, setAba] = useState<Aba>("ativas");
  const [emVoo, setEmVoo] = useState<ReadonlySet<string>>(new Set());
  const [mensagem, setMensagem] = useState("");
  /** Meta que saiu da lista e quem recebe o foco quando o refetch a tirar da tela (WCAG 2.4.3). */
  const focoApos = useRef<{ removida: string; destino: string | null }>(undefined);
  const arquivadas = aba === "arquivadas";
  const metas = useConsulta<{ metas: Meta[] }>(
    arquivadas ? "/api/v1/metas?arquivadas=true" : "/api/v1/metas",
    revisao,
  );

  useEffect(() => {
    const pendente = focoApos.current;
    if (metas.estado !== "ok" || !pendente) return;
    const lista = metas.dados.metas;
    if (lista.some((m) => m.id === pendente.removida)) return;
    focoApos.current = undefined;
    const botao = pendente.destino
      ? document.querySelector<HTMLElement>(`[data-acao-meta="${CSS.escape(pendente.destino)}"]`)
      : document.getElementById("titulo-metas");
    botao?.focus();
  }, [metas]);

  /** Uma meta com pedido em voo fica travada: um segundo clique não manda outro PATCH. */
  async function alterar(meta: Meta, corpo: object, sucesso: string) {
    if (emVoo.has(meta.id)) return;
    setEmVoo((atual) => new Set(atual).add(meta.id));
    const resposta = await fetch(`/api/v1/metas/${meta.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    }).catch(() => undefined);
    setEmVoo((atual) => {
      const restante = new Set(atual);
      restante.delete(meta.id);
      return restante;
    });
    const falha = resposta && MENSAGENS_DE_FALHA[resposta.status];
    if (resposta?.ok) anunciar(sucesso);
    else anunciar(falha ?? "Não conseguimos salvar. Tente de novo.");
    if (resposta?.ok && "arquivada" in corpo && metas.estado === "ok") {
      const lista = metas.dados.metas;
      const posicao = lista.findIndex((m) => m.id === meta.id);
      const vizinha = lista[posicao + 1] ?? lista[posicao - 1];
      focoApos.current = { removida: meta.id, destino: vizinha?.id ?? null };
    }
    if (resposta?.ok || resposta?.status === 404) setRevisao((n) => n + 1);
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

  const travada = (meta: Meta) => !online || emVoo.has(meta.id);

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
        <h2 id="titulo-metas" tabIndex={-1} className="text-2xl">
          Metas
        </h2>
        {/* Sempre no cabeçalho: com a primeira meta o botão do estado vazio sumiria e o diálogo
            não teria para onde devolver o foco (WCAG 2.4.3). */}
        {botao}
      </div>
      <Link para="/resumo" className="link inline-flex min-h-11 items-center">
        Ver o que os filhos veem
      </Link>
      <p role="status" className={mensagem ? "mt-3 text-success" : "sr-only"}>
        {mensagem}
      </p>
      <MetaPoupanca anunciar={anunciar} />

      {metas.estado === "carregando" && <Carregando />}
      {metas.estado === "falha" && (
        <Aviso alerta>
          <p>Não conseguimos carregar as metas.</p>
          <button type="button" className="botao mt-2" onClick={() => setRevisao((n) => n + 1)}>
            Tentar de novo
          </button>
        </Aviso>
      )}
      <div role="group" aria-label="Filtro de metas" className="mt-3 flex flex-wrap gap-2">
        {(["ativas", "arquivadas"] as const).map((valor) => (
          <button
            key={valor}
            type="button"
            className="botao aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary"
            aria-pressed={aba === valor}
            onClick={() => setAba(valor)}
          >
            {valor === "ativas" ? "Ativas" : "Arquivadas"}
          </button>
        ))}
      </div>

      {metas.estado === "ok" && metas.dados.metas.length === 0 && arquivadas && (
        <Aviso>Nenhuma meta arquivada.</Aviso>
      )}
      {metas.estado === "ok" && metas.dados.metas.length === 0 && !arquivadas && (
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
              {!arquivadas && (
                <label className="mt-2 flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={meta.visivelFilhos}
                    disabled={travada(meta)}
                    onChange={(e) =>
                      void alterar(
                        meta,
                        { visivelFilhos: e.target.checked },
                        e.target.checked ? "Meta visível aos filhos." : "Meta oculta dos filhos.",
                      )
                    }
                  />
                  Visível aos filhos
                </label>
              )}
              {meta.visivelFilhos && !arquivadas && (
                <p aria-hidden="true" className="text-sm text-text-muted">
                  ◉ visível aos filhos
                </p>
              )}
              {meta.atingida && (
                <p className="mt-1 font-medium text-success">
                  <span aria-hidden="true">✓ </span>meta atingida
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {!arquivadas && (
                  <button
                    type="button"
                    className="botao"
                    aria-label={`Editar ${meta.nome}`}
                    disabled={travada(meta)}
                    onClick={() => setEditando(meta)}
                  >
                    Editar
                  </button>
                )}
                <button
                  type="button"
                  className="botao"
                  data-acao-meta={meta.id}
                  aria-label={`${arquivadas ? "Desarquivar" : "Arquivar"} ${meta.nome}`}
                  disabled={travada(meta)}
                  onClick={() =>
                    void alterar(
                      meta,
                      { arquivada: !arquivadas },
                      arquivadas ? "Meta desarquivada." : "Meta arquivada.",
                    )
                  }
                >
                  {arquivadas ? "Desarquivar" : "Arquivar"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editando && (
        <FormularioMeta
          meta={editando}
          aoFechar={() => setEditando(undefined)}
          aoSalvar={() => {
            setEditando(undefined);
            setRevisao((n) => n + 1);
            anunciar("Meta salva.");
          }}
        />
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
