/**
 * FFN-T13 — quem passou pelo Access mas não é membro pede acesso e acompanha o pedido.
 * Sem e-mail (o contrato do /eu não traz), sem finanças e sem menu do app.
 *
 * Estados: carregando (skeleton ao atualizar; a primeira carga é do App), vazio (sem pedido),
 * erro (alerta com Tentar de novo), sucesso (pendente, anunciado em aria-live), sem permissão
 * (rejeitado ou vencido, com Pedir de novo) e offline (botões com aria-disabled).
 *
 * Ajuda contextual inline: a Central de Ajuda (API e flag) só existe para membros, então o
 * botão "?" abre aqui um resumo de comum/primeiros-passos.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import logoEscuro from "../../../../../assets/marca/famfinance-logo-dark-sem-subtitulo-transparent.png";
import logoClaro from "../../../../../assets/marca/famfinance-logo-light-sem-subtitulo-transparent.png";
import { consultar, type Eu, type SolicitacaoDoEu } from "../../api";
import { Carregando } from "../../componentes/Estados";
import { useAtalho } from "../../navegacao";
import { limparAparelho } from "../../offline/limpar-aparelho";

import { CAMINHO_SAIR } from "./EntreComGoogle";
import {
  formatarData,
  liberaEm,
  MENSAGENS_PEDIDO,
  sairApagando,
  solicitacaoValida,
  solicitarAcesso,
  type ErroPedido,
} from "./pedido-acesso";

export { formatarData };

const OFFLINE = "Sem internet. Tente de novo quando voltar.";
const MENSAGENS_STATUS = {
  semMudanca: "Seu pedido continua aguardando autorização.",
  atualizado: "Status atualizado.",
  falhaAtualizar: "Não conseguimos atualizar o status agora.",
} as const;

const TITULOS = {
  nenhum: "Solicitar acesso",
  pendente: "Aguardando autorização",
  rejeitada: "Pedido não autorizado",
  expirada: "Pedido vencido",
} as const;

export interface PropsCartao {
  solicitacao: SolicitacaoDoEu | undefined;
  /** Relógio da tela: decide se já passou a espera de 24 h para pedir de novo. */
  agora: Date;
  online: boolean;
  ocupado: boolean;
  atualizando: boolean;
  erro: ErroPedido | null;
  aviso: string;
  ajudaAberta: boolean;
  saindo: boolean;
  aoSair: () => void;
  aoSolicitar: () => void;
  aoAtualizar: () => void;
  aoTentarDeNovo: () => void;
  aoAlternarAjuda: () => void;
}

/** Rejeitado ou vencido há menos de 24 h: o servidor ainda recusaria um pedido novo. */
const emEspera = (solicitacao: SolicitacaoDoEu | undefined, agora: Date) =>
  solicitacao !== undefined && solicitacao.status !== "pendente" && liberaEm(solicitacao) > agora;

function Situacao({
  solicitacao,
  agora,
}: {
  solicitacao: SolicitacaoDoEu | undefined;
  agora: Date;
}) {
  if (solicitacao === undefined) return <p>Seu e-mail ainda não tem acesso à família.</p>;
  const feito = (
    <p className="text-text-muted">Pedido feito em {formatarData(solicitacao.criadoEm)}.</p>
  );
  if (solicitacao.status === "pendente") {
    return (
      <>
        <p>O administrador da família ainda não analisou o seu pedido.</p>
        {feito}
        <p className="text-text-muted">Vale até {formatarData(solicitacao.expiraEm)}.</p>
      </>
    );
  }
  return (
    <>
      <p className="font-medium">
        {solicitacao.status === "rejeitada"
          ? "Seu pedido não foi autorizado."
          : "Seu pedido venceu."}
      </p>
      {feito}
      <p>
        {emEspera(solicitacao, agora)
          ? `Você pode pedir de novo a partir de ${formatarData(liberaEm(solicitacao).toISOString())}.`
          : "Você já pode pedir de novo."}
      </p>
    </>
  );
}

function AjudaInline({ aberta }: { aberta: boolean }) {
  // Sempre montada (com hidden) para o aria-controls apontar para um elemento que existe.
  return (
    <div id="ajuda-acesso" hidden={!aberta} className="rounded-md border border-border p-3 text-sm">
      <p className="font-medium">Como funciona</p>
      <ol className="mt-1 list-decimal space-y-1 pl-5">
        <li>Toque em Solicitar acesso.</li>
        <li>O administrador da família analisa o pedido.</li>
        <li>Volte a esta tela e toque em Atualizar para ver se foi autorizado.</li>
      </ol>
      <p className="mt-2">
        O pedido vale 7 dias. Se for recusado ou vencer, dá para pedir de novo 24 horas depois do
        último pedido. Até a autorização, nenhum dado da família aparece.
      </p>
    </div>
  );
}

function Sair({ online, saindo, aoSair }: Pick<PropsCartao, "online" | "saindo" | "aoSair">) {
  const inativo = !online || saindo;
  // aria-disabled (e não disabled) mantém o botão focável, sem ação.
  return (
    <button
      type="button"
      className="botao w-full tablet:w-auto"
      aria-disabled={inativo || undefined}
      onClick={() => {
        if (!inativo) aoSair();
      }}
    >
      {saindo ? "Saindo…" : "Sair"}
    </button>
  );
}

function AcaoPrincipal(p: PropsCartao) {
  const pendente = p.solicitacao?.status === "pendente";
  const inativo = !p.online || p.ocupado || p.atualizando || emEspera(p.solicitacao, p.agora);
  const rotulo = p.atualizando
    ? "Atualizando…"
    : p.ocupado
      ? "Enviando…"
      : pendente
        ? "Atualizar"
        : p.solicitacao === undefined
          ? "Solicitar acesso"
          : "Pedir de novo";
  return (
    <button
      type="button"
      className="botao-primario w-full tablet:w-auto"
      onClick={() => {
        if (!inativo) (pendente ? p.aoAtualizar : p.aoSolicitar)();
      }}
      aria-disabled={inativo || undefined}
    >
      {rotulo}
    </button>
  );
}

export function CartaoAcesso(p: PropsCartao) {
  const titulo = TITULOS[p.solicitacao?.status ?? "nenhum"];
  const h1 = useRef<HTMLHeadingElement>(null);

  // Foco no título ao abrir e a cada mudança de estado (WCAG 2.4.3).
  useEffect(() => {
    h1.current?.focus();
  }, [titulo]);

  return (
    <main className="mx-auto flex min-h-dvh w-full flex-col justify-center gap-4 p-4 tablet:max-w-120 tablet:p-8">
      <picture className="self-center">
        <source srcSet={logoEscuro} media="(prefers-color-scheme: dark)" />
        <img src={logoClaro} alt="FamFinance" className="h-10 w-auto" />
      </picture>
      <section
        aria-labelledby="titulo-acesso"
        className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 tablet:p-6"
      >
        <div className="flex items-start justify-between gap-2">
          <h1 id="titulo-acesso" ref={h1} tabIndex={-1} className="text-2xl wrap-anywhere">
            {titulo}
          </h1>
          <button
            type="button"
            className="botao shrink-0 rounded-full"
            aria-expanded={p.ajudaAberta}
            aria-controls="ajuda-acesso"
            aria-label="Ajuda desta tela"
            onClick={p.aoAlternarAjuda}
          >
            ?
          </button>
        </div>
        <AjudaInline aberta={p.ajudaAberta} />
        {/* Região sempre montada: a perda de conexão é anunciada ao aparecer o texto. */}
        <div role="status" aria-live="polite">
          {!p.online && <p className="rounded-md border border-border bg-surface p-4">{OFFLINE}</p>}
        </div>
        <div role="status" aria-live="polite" className={p.aviso ? "text-success" : "sr-only"}>
          {p.aviso}
        </div>
        {p.atualizando ? <Carregando /> : <Situacao solicitacao={p.solicitacao} agora={p.agora} />}
        {p.erro !== null && (
          <div role="alert" className="rounded-md border border-error p-3">
            <p className="font-medium text-error">Erro: {p.erro.mensagem}</p>
            {p.erro.repetir && (
              <button
                type="button"
                className="botao mt-2 w-full tablet:w-auto"
                onClick={() => {
                  if (p.online) p.aoTentarDeNovo();
                }}
                aria-disabled={!p.online || undefined}
              >
                Tentar de novo
              </button>
            )}
            {p.erro.reentrar === true && (
              <button
                type="button"
                className="botao mt-2 w-full tablet:w-auto"
                onClick={() => window.location.reload()}
              >
                Entrar de novo
              </button>
            )}
          </div>
        )}
        <div className="flex flex-col gap-2 tablet:flex-row tablet:flex-wrap">
          <AcaoPrincipal {...p} />
          <Sair online={p.online} saindo={p.saindo} aoSair={p.aoSair} />
        </div>
      </section>
    </main>
  );
}

interface PropsTela {
  inicial: SolicitacaoDoEu | undefined;
  online: boolean;
  /** O /eu mudou de natureza (virou membro ou recusa): o App consulta de novo e segue o fluxo. */
  aoRecarregarEu: () => void;
}

type Acao = "pedir" | "atualizar";

export function AguardandoAutorizacao({ inicial, online, aoRecarregarEu }: PropsTela) {
  const [solicitacao, setSolicitacao] = useState(() => solicitacaoValida(inicial));
  const [agora, setAgora] = useState(() => new Date());
  const [ocupado, setOcupado] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState<ErroPedido | null>(null);
  const [aviso, setAviso] = useState("");
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [ultimaAcao, setUltimaAcao] = useState<Acao>("pedir");
  const [saindo, setSaindo] = useState(false);

  const alternarAjuda = useCallback(() => setAjudaAberta((aberta) => !aberta), []);
  useAtalho("?", alternarAjuda);

  // Libera o "Pedir de novo" quando acabam as 24 h, sem precisar recarregar.
  const libera = solicitacao && solicitacao.status !== "pendente" ? liberaEm(solicitacao) : null;
  const liberaMs = libera?.getTime() ?? 0;
  useEffect(() => {
    const falta = liberaMs - Date.now();
    if (falta <= 0) return;
    const relogio = window.setTimeout(() => setAgora(new Date()), falta + 1000);
    return () => window.clearTimeout(relogio);
  }, [liberaMs]);

  async function atualizar(avisoFinal?: string) {
    setUltimaAcao("atualizar");
    setAtualizando(true);
    setErro(null);
    // O aviso de quem chamou (ex.: já pendente) fica mesmo se a consulta falhar.
    setAviso(avisoFinal ?? "");
    const resultado = await consultar<Eu>("/api/v1/eu");
    setAtualizando(false);
    setAgora(new Date());
    if (resultado.estado === "ok" && !resultado.doCache) {
      if (!resultado.dados.semCadastro) return aoRecarregarEu();
      const nova = solicitacaoValida(resultado.dados.solicitacao);
      setSolicitacao(nova);
      const igual = nova?.status === "pendente" && solicitacao?.status === "pendente";
      setAviso(avisoFinal ?? (igual ? MENSAGENS_STATUS.semMudanca : MENSAGENS_STATUS.atualizado));
      return;
    }
    if (resultado.estado === "falha" && resultado.status === 401) {
      setErro({ mensagem: MENSAGENS_PEDIDO.sessao, repetir: false, reentrar: true });
      return;
    }
    // Outros 403 (ex.: entrar com Google) também são tratados pelo App ao consultar de novo.
    if (resultado.estado === "falha" && resultado.status === 403) return aoRecarregarEu();
    setErro({ mensagem: MENSAGENS_STATUS.falhaAtualizar, repetir: true });
  }

  async function pedir() {
    setUltimaAcao("pedir");
    setOcupado(true);
    setErro(null);
    setAviso("");
    const resultado = await solicitarAcesso(solicitacao, new Date());
    setOcupado(false);
    setAgora(new Date());
    if (resultado.ok) {
      setSolicitacao(resultado.solicitacao);
      setAviso(MENSAGENS_PEDIDO.enviado);
    } else if (resultado.motivo === "consultar") {
      await atualizar(resultado.aviso);
    } else {
      setErro(resultado.erro);
    }
  }

  async function sair() {
    setSaindo(true);
    setErro(null);
    setAviso("");
    const falha = await sairApagando(
      limparAparelho,
      () => window.location.assign(CAMINHO_SAIR),
      setAviso,
    );
    // Com sucesso, `saindo` fica até a navegação: o botão não volta a ficar ativo.
    if (falha) {
      setErro(falha);
      setSaindo(false);
    }
  }

  return (
    <CartaoAcesso
      solicitacao={solicitacao}
      agora={agora}
      online={online}
      ocupado={ocupado}
      atualizando={atualizando}
      erro={erro}
      aviso={aviso}
      ajudaAberta={ajudaAberta}
      saindo={saindo}
      aoSair={() => void sair()}
      aoSolicitar={() => void pedir()}
      aoAtualizar={() => void atualizar()}
      aoTentarDeNovo={() => void (ultimaAcao === "pedir" ? pedir() : atualizar())}
      aoAlternarAjuda={alternarAjuda}
    />
  );
}
