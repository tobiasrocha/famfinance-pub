/**
 * FFN-T10-CA-11/CA-12 — o administrador autoriza (adulto ou filho) ou rejeita pedidos de acesso.
 * Estados: carregando, vazio, erro, offline (botões com aria-disabled), sucesso (aria-live) e
 * parcial (erro de uma solicitação sem esconder as outras). A ajuda contextual é a da aba.
 */
import { useEffect, useRef, useState } from "react";

import { useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";

import {
  decidirSolicitacao,
  type Decisao,
  type EstadoSolicitacoes,
  type Solicitacao,
} from "./solicitacoes";

type Acao = "adulto" | "filho" | "rejeitar";
export interface Confirmacao {
  id: string;
  acao: Acao;
}

export interface PropsLista {
  estado: EstadoSolicitacoes;
  pendentes: Solicitacao[];
  online: boolean;
  confirmando: Confirmacao | null;
  ocupado: boolean;
  erros: Record<string, string>;
  resultado: string;
  falhaAtualizar?: boolean;
  aoPedir: (id: string, acao: Acao) => void;
  aoConfirmar: () => void;
  aoCancelar: () => void;
  aoRecarregar: () => void;
}

const formatar = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export const contarPendentes = (n: number) => (n === 1 ? "1 pendente" : `${n} pendentes`);

/** Texto para leitor de tela, com concordância. */
export const pendentesPorExtenso = (n: number) =>
  n === 1 ? "1 solicitação pendente" : `${n} solicitações pendentes`;

/** Selo da aba Membros: número visual e texto falado; o texto não começa com vírgula, que o leitor lê como pausa solta. */
export function ContadorPendentes({ n }: { n: number }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="ml-2 rounded-md border border-border bg-surface px-2 text-sm text-text"
      >
        {n}
      </span>
      <span className="sr-only">{` (${pendentesPorExtenso(n)})`}</span>
    </>
  );
}

const ROTULO: Record<Acao, string> = {
  adulto: "Autorizar como adulto",
  filho: "Autorizar como filho",
  rejeitar: "Rejeitar",
};

function Pergunta({ s, acao }: { s: Solicitacao; acao: Acao }) {
  return acao === "rejeitar" ? (
    <p className="wrap-anywhere">{`Rejeitar a solicitação de ${s.email}? A pessoa continua sem acesso.`}</p>
  ) : (
    <p className="wrap-anywhere">
      {`Autorizar ${s.email} como ${acao}? A pessoa passa a entrar no FamFinance com esse papel.`}
    </p>
  );
}

function Item({ s, p }: { s: Solicitacao; p: PropsLista }) {
  const ativa = p.confirmando?.id === s.id ? p.confirmando : null;
  const inativo = !p.online || p.ocupado;
  const botoes = useRef<Partial<Record<Acao, HTMLButtonElement | null>>>({});
  const confirmar = useRef<HTMLButtonElement>(null);
  const origem = useRef<Acao | null>(null);

  // Foco (WCAG 2.4.3): a confirmação recebe o foco; ao fechar sem sucesso, volta ao botão de origem.
  const acaoAtiva = ativa?.acao ?? null;
  useEffect(() => {
    if (acaoAtiva !== null) {
      origem.current = acaoAtiva;
      confirmar.current?.focus();
    } else if (origem.current !== null) {
      const voltar = botoes.current[origem.current];
      origem.current = null;
      const perdido = document.activeElement === null || document.activeElement === document.body;
      if (perdido) voltar?.focus();
    }
  }, [acaoAtiva]);

  // aria-disabled (e não disabled) mantém o botão focável; o clique é ignorado.
  const pedir = (acao: Acao) => () => {
    if (!inativo) p.aoPedir(s.id, acao);
  };
  const erro = p.erros[s.id];
  return (
    <li className="rounded-md border border-border bg-surface p-3">
      <p className="font-medium wrap-anywhere">{s.email}</p>
      {s.nome !== null && <p className="text-sm wrap-anywhere text-text-muted">{s.nome}</p>}
      <p className="text-sm text-text-muted">
        Pedido em {formatar(s.criadoEm)} · Válido até {formatar(s.expiraEm)}
      </p>
      {erro !== undefined && (
        <p role="alert" className="mt-2 text-sm font-medium text-error">
          Erro: {erro}
        </p>
      )}
      {ativa ? (
        <div
          role="group"
          aria-label={`Confirmar decisão para ${s.email}`}
          className="mt-3"
          onKeyDown={(e) => {
            if (e.key === "Escape") p.aoCancelar();
          }}
        >
          <Pergunta s={s} acao={ativa.acao} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              ref={confirmar}
              type="button"
              className="botao-primario"
              aria-disabled={inativo || undefined}
              onClick={() => {
                if (!inativo) p.aoConfirmar();
              }}
            >
              {p.ocupado ? "Enviando…" : "Confirmar"}
            </button>
            <button type="button" className="botao" onClick={p.aoCancelar}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2 tablet:flex-row tablet:flex-wrap">
          {(Object.keys(ROTULO) as Acao[]).map((acao) => (
            <button
              key={acao}
              ref={(el) => {
                botoes.current[acao] = el;
              }}
              type="button"
              className={acao === "rejeitar" ? "botao" : "botao-primario"}
              aria-disabled={inativo || undefined}
              aria-label={`${ROTULO[acao]}: ${s.email}`}
              onClick={pedir(acao)}
            >
              {ROTULO[acao]}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

export function ListaSolicitacoes(p: PropsLista) {
  // Solicitação que saiu da lista (ex.: decidida por outro administrador): o erro não se perde.
  const soltos = Object.entries(p.erros).filter(([id]) => !p.pendentes.some((s) => s.id === id));
  return (
    <section aria-labelledby="titulo-solicitacoes" className="mt-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-solicitacoes" tabIndex={-1} className="text-xl">
          Solicitações de acesso
        </h2>
        {p.estado === "ok" && p.pendentes.length > 0 && (
          <span className="rounded-md border border-border bg-surface px-2 text-sm font-medium">
            {contarPendentes(p.pendentes.length)}
          </span>
        )}
      </div>

      {!p.online && (
        <Aviso>
          Sem internet. Conecte-se para decidir as solicitações; os botões ficam inativos até lá.
        </Aviso>
      )}
      <div role="status" aria-live="polite" className={p.resultado ? "mt-3" : "sr-only"}>
        <p className="text-success wrap-anywhere">{p.resultado}</p>
      </div>

      {soltos.length > 0 && (
        <Aviso alerta>
          {soltos.map(([id, mensagem]) => (
            <p key={id}>Erro: {mensagem}</p>
          ))}
        </Aviso>
      )}

      {p.falhaAtualizar === true && p.estado === "ok" && (
        <Aviso alerta>
          Não foi possível atualizar a lista. Os dados abaixo podem estar defasados.
        </Aviso>
      )}

      {p.estado === "carregando" && <Carregando />}
      {p.estado === "erro" && (
        <Aviso alerta>
          <p>Não conseguimos carregar as solicitações.</p>
          <button type="button" className="botao mt-2" onClick={p.aoRecarregar}>
            Tentar de novo
          </button>
        </Aviso>
      )}
      {p.estado === "ok" && p.pendentes.length === 0 && (
        <p className="mt-3 text-text-muted">Nenhuma solicitação pendente.</p>
      )}
      {p.estado === "ok" && p.pendentes.length > 0 && (
        <ul role="list" className="mt-3 space-y-3">
          {p.pendentes.map((s) => (
            <Item key={s.id} s={s} p={p} />
          ))}
        </ul>
      )}
    </section>
  );
}

interface PropsSecao {
  estado: EstadoSolicitacoes;
  pendentes: Solicitacao[];
  falhaAtualizar: boolean;
  recarregar: () => void;
  remover: (id: string) => void;
  aoDecidir: () => void;
}

const comoDecisao = (acao: Acao): Decisao =>
  acao === "rejeitar" ? { decisao: "rejeitar" } : { decisao: "autorizar", papel: acao };

const RESULTADO: Record<Acao, string> = {
  adulto: "autorizada como adulto.",
  filho: "autorizada como filho.",
  rejeitar: "rejeitada.",
};

export function SecaoSolicitacoes({
  estado,
  pendentes,
  falhaAtualizar,
  recarregar,
  remover,
  aoDecidir,
}: PropsSecao) {
  const online = useOnline();
  const [confirmando, setConfirmando] = useState<Confirmacao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState("");

  async function confirmar() {
    if (!confirmando) return;
    const { id, acao } = confirmando;
    const alvo = pendentes.find((s) => s.id === id);
    setOcupado(true);
    const retorno = await decidirSolicitacao(id, comoDecisao(acao));
    setOcupado(false);
    setConfirmando(null);
    if (retorno.ok) {
      setErros({});
      remover(id);
      aoDecidir();
      // O item decidido sai da tela: o foco vai para o título, que não some.
      document.getElementById("titulo-solicitacoes")?.focus();
      setResultado(`Solicitação de ${alvo?.email ?? "pessoa"} ${RESULTADO[acao]}`);
    } else {
      setErros((atual) => ({ ...atual, [id]: retorno.mensagem }));
      setResultado("");
    }
    // Também após um 409, a lista precisa refletir o que outro administrador decidiu.
    recarregar();
  }

  return (
    <ListaSolicitacoes
      estado={estado}
      pendentes={pendentes}
      online={online}
      confirmando={confirmando}
      ocupado={ocupado}
      erros={erros}
      resultado={resultado}
      falhaAtualizar={falhaAtualizar}
      aoPedir={(id, acao) => {
        setResultado("");
        setConfirmando({ id, acao });
      }}
      aoConfirmar={() => void confirmar()}
      aoCancelar={() => setConfirmando(null)}
      aoRecarregar={recarregar}
    />
  );
}
