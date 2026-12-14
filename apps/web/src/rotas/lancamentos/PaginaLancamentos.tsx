/** FFN-T03 — lançamentos do mês, com busca e filtros. */
import { hojeEmSaoPaulo } from "@famfinance/core";
import { useCallback, useEffect, useRef, useState } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { SeletorDeMes } from "../../componentes/SeletorDeMes";
import { useAtalho } from "../../navegacao";
import { useFila } from "../lancar/envio";

import { diaMes, pedir } from "./acoes";
import { DetalheLancamento } from "./DetalheLancamento";
import { DialogoPagamento } from "./DialogoPagamento";
import { BarraDeBusca, descreverFiltros, SEM_FILTROS, urlDaLista, useAtrasado } from "./Filtros";
import { FormularioLancamento } from "./FormularioLancamento";
import { ListaLancamentos, type AcoesDaLista } from "./ListaLancamentos";
import {
  type Lancamento,
  type OpcaoCategoria,
  type OpcaoConta,
  type PaginaDeLancamentos,
} from "./tipos";

/** Busca a próxima página quando o botão aparece na tela; o clique também serve. */
function CarregarMais({ aoPedir }: { aoPedir: () => void }) {
  const observar = useCallback(
    (botao: HTMLButtonElement | null) => {
      if (!botao) return;
      const observador = new IntersectionObserver(([entrada]) => {
        if (!entrada?.isIntersecting) return;
        observador.disconnect();
        aoPedir();
      });
      observador.observe(botao);
      return () => observador.disconnect();
    },
    [aoPedir],
  );
  return (
    <button ref={observar} type="button" className="botao mt-4 w-full" onClick={aoPedir}>
      Carregar mais
    </button>
  );
}

/** As páginas além da primeira; quem usa troca a `key` ao mudar de mês ou salvar. */
function useMaisPaginas(url: string, primeira: PaginaDeLancamentos | undefined) {
  const [extra, setExtra] = useState<{ url: string; itens: Lancamento[]; cursor: string | null }>();
  const [falhou, setFalhou] = useState(false);
  const atual = extra?.url === url ? extra : undefined;
  const cursor = atual ? atual.cursor : (primeira?.proximoCursor ?? null);
  const anteriores = atual?.itens;

  const carregar = useCallback(() => {
    if (cursor === null) return;
    setFalhou(false);
    void fetch(`${url}&cursor=${encodeURIComponent(cursor)}`)
      .then(async (resposta) => {
        if (!resposta.ok) throw new Error();
        const pagina = (await resposta.json()) as PaginaDeLancamentos;
        setExtra({
          url,
          itens: [...(anteriores ?? []), ...pagina.itens],
          cursor: pagina.proximoCursor,
        });
      })
      .catch(() => setFalhou(true));
  }, [url, cursor, anteriores]);

  return {
    itens: [...(primeira?.itens ?? []), ...(anteriores ?? [])],
    temMais: cursor !== null,
    falhou,
    carregar,
  };
}

function LancamentosDoMes(props: {
  url: string;
  contas: OpcaoConta[];
  categorias: OpcaoCategoria[];
  /** O que mudou depois da consulta, sem recarregar a lista. */
  alterados: Map<string, Lancamento>;
  acoes: AcoesDaLista;
  aoTentarDeNovo: () => void;
  /** Lançamento a abrir assim que aparecer, vindo do painel. */
  abrirId: string | null;
  aoAbrir: () => void;
  /** Os filtros em uso, em palavras; vazio sem filtro. */
  filtros: string[];
  aoLimpar: () => void;
}) {
  const consulta = useConsulta<PaginaDeLancamentos>(props.url);
  const paginas = useMaisPaginas(props.url, consulta.estado === "ok" ? consulta.dados : undefined);

  const { abrirId, aoAbrir, acoes } = props;
  const pedido = paginas.itens.find((item) => item.id === abrirId);
  const { temMais, carregar } = paginas;
  useEffect(() => {
    if (abrirId === null || consulta.estado !== "ok") return;
    // Pode estar numa página seguinte.
    if (!pedido && temMais) return carregar();
    if (pedido && acoes.podeAgir) acoes.abrir(pedido);
    aoAbrir();
  }, [abrirId, consulta.estado, pedido, temMais, carregar, acoes, aoAbrir]);

  if (consulta.estado === "carregando") return <Carregando />;
  if (consulta.estado === "falha") return <Falha aoTentarDeNovo={props.aoTentarDeNovo} />;
  if (paginas.itens.length === 0) {
    if (props.filtros.length === 0) return <Aviso>Nenhum lançamento neste mês.</Aviso>;
    return (
      <Aviso>
        <p>Nenhum lançamento com esses filtros.</p>
        <p className="text-sm wrap-anywhere">{props.filtros.join(" · ")}</p>
        <button type="button" className="botao mt-2" onClick={props.aoLimpar}>
          Limpar filtros
        </button>
      </Aviso>
    );
  }

  const nomes = (lista: { id: string; nome: string }[]) =>
    new Map(lista.map((item) => [item.id, item.nome]));
  return (
    <>
      <ListaLancamentos
        itens={paginas.itens.map((item) => ({ ...item, ...props.alterados.get(item.id) }))}
        acoes={props.acoes}
        categorias={nomes(props.categorias)}
        contas={nomes(props.contas)}
      />
      {paginas.falhou ? (
        <Falha aoTentarDeNovo={paginas.carregar} />
      ) : (
        paginas.temMais && <CarregarMais aoPedir={paginas.carregar} />
      )}
    </>
  );
}

function Falha({ aoTentarDeNovo }: { aoTentarDeNovo: () => void }) {
  return (
    <Aviso alerta>
      <p>Não conseguimos carregar os lançamentos.</p>
      <button type="button" className="botao mt-2" onClick={aoTentarDeNovo}>
        Tentar de novo
      </button>
    </Aviso>
  );
}

export function PaginaLancamentos() {
  const online = useOnline();
  // Uma despesa rápida enviada com a lista aberta aparece sem recarregar a página.
  const { enviadas } = useFila();
  // O painel manda o mês e o lançamento pelo endereço.
  const [mes, setMes] = useState(
    () => new URLSearchParams(location.search).get("mes") ?? hojeEmSaoPaulo().slice(0, 7),
  );
  const [abrirId, setAbrirId] = useState(() => new URLSearchParams(location.search).get("abrir"));
  const jaAbriu = useCallback(() => {
    setAbrirId(null);
    history.replaceState(null, "", location.pathname);
  }, []);
  const [revisao, setRevisao] = useState(0);
  const [lancando, setLancando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => void }>({ texto: "" });
  const [aberto, setAberto] = useState<Lancamento>();
  const [pagando, setPagando] = useState<Lancamento>();
  const [alterados, setAlterados] = useState(() => new Map<string, Lancamento>());
  // Com as arquivadas: lançamentos antigos ainda apontam para elas.
  const contas = useConsulta<{ contas: OpcaoConta[] }>("/api/v1/contas?arquivadas=true", revisao);
  const categorias = useConsulta<OpcaoCategoria[]>("/api/v1/categorias", revisao);

  const apoio =
    contas.estado === "ok" && categorias.estado === "ok"
      ? { contas: contas.dados.contas, categorias: categorias.dados }
      : undefined;
  const podeLancar = online && apoio !== undefined;
  const abrir = () => {
    if (!podeLancar) return;
    setAviso({ texto: "" });
    setLancando(true);
  };
  useAtalho("n", abrir);
  const [filtros, setFiltros] = useState(SEM_FILTROS);
  // Espera a digitação parar antes de consultar.
  const atrasados = useAtrasado(filtros);
  // Sem internet só existe a cópia do mês.
  const aplicados = online ? atrasados : SEM_FILTROS;
  const url = urlDaLista(mes, aplicados);
  const busca = useRef<HTMLInputElement>(null);
  useAtalho("/", () => busca.current?.focus());
  const tentarDeNovo = () => {
    setAlterados(new Map());
    setRevisao((n) => n + 1);
  };

  // Junta com o que já havia: as respostas de alteração não trazem os anexos.
  const mostrar = (item: Lancamento) =>
    setAlterados((antes) => new Map(antes).set(item.id, { ...antes.get(item.id), ...item }));

  /** Aplica a resposta na linha; em conflito, busca a lista de novo. */
  async function mudar(...pedido: Parameters<typeof pedir>) {
    const resposta = await pedir(...pedido);
    if ("lancamento" in resposta) {
      mostrar(resposta.lancamento);
      return true;
    }
    setAviso({ texto: resposta.erro });
    if (resposta.mudou) tentarDeNovo();
    return false;
  }

  async function mudarEAvisar(texto: string, pedido: Parameters<typeof pedir>) {
    setAberto(undefined);
    setAviso({ texto: "" });
    if (await mudar(...pedido)) setAviso({ texto });
  }

  async function cancelar(item: Lancamento) {
    setAberto(undefined);
    setAviso({ texto: "" });
    if (!(await mudar(item.id, "PATCH", { estado: "cancelado" }))) return;
    setAviso({
      texto: "Lançamento cancelado.",
      desfazer: () =>
        void mudarEAvisar("Cancelamento desfeito.", [item.id, "PATCH", { estado: "previsto" }]),
    });
  }

  function pagou(antes: Lancamento, pago: Lancamento) {
    setPagando(undefined);
    mostrar(pago);
    const verbo = pago.tipo === "despesa" ? "Pago" : "Recebido";
    setAviso({
      texto: `${verbo} em ${diaMes(pago.pagoEm ?? "")}.`,
      desfazer: () =>
        void (async () => {
          setAviso({ texto: "" });
          if (!(await mudar(antes.id, "DELETE"))) return;
          // O pagamento pode ter trocado a conta: o previsto volta para a de antes.
          if (pago.contaId !== antes.contaId) {
            if (!(await mudar(antes.id, "PATCH", { contaId: antes.contaId }))) return;
          }
          setAviso({ texto: "Pagamento desfeito." });
        })(),
    });
  }

  const acoes: AcoesDaLista = {
    podeAgir: online,
    abrir: setAberto,
    pagar: (item) => {
      setAberto(undefined);
      setAviso({ texto: "" });
      setPagando(item);
    },
    cancelar: (item) => void cancelar(item),
  };

  /** Cancela as parcelas ainda previstas; as já pagas ficam como estão. */
  async function desfazerParcelamento(parcelas: Lancamento[]) {
    setAviso({ texto: "" });
    for (const parcela of parcelas) {
      const resposta = await pedir(parcela.id, "PATCH", { estado: "cancelado" });
      if ("erro" in resposta && !resposta.mudou) {
        setAviso({
          texto: resposta.erro,
          desfazer: () => void desfazerParcelamento(parcelas),
        });
        tentarDeNovo();
        return;
      }
    }
    setAviso({ texto: "Parcelamento desfeito." });
    tentarDeNovo();
  }

  async function encerrarRepeticao(item: Lancamento) {
    if (
      !window.confirm("Encerrar a repetição? Os próximos meses ainda não pagos serão cancelados.")
    )
      return;
    setAberto(undefined);
    setAviso({ texto: "" });
    const resposta = await fetch(`/api/v1/recorrencias/${item.recorrenciaId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ativa: false }),
    }).catch(() => undefined);
    if (!resposta?.ok) {
      setAviso({ texto: "Não conseguimos salvar. Confira a internet e tente de novo." });
      return;
    }
    setAviso({ texto: "Repetição encerrada. Os próximos meses foram cancelados." });
    tentarDeNovo();
  }

  function salvou(vencimento: string, criado?: Lancamento[] | "repeticao") {
    setLancando(false);
    setAberto(undefined);
    if (Array.isArray(criado)) {
      setAviso({
        texto: `${criado.length} parcelas criadas.`,
        desfazer: () => void desfazerParcelamento(criado),
      });
    } else {
      setAviso({ texto: criado ? "Repetição criada." : "Lançamento salvo." });
    }
    setMes(vencimento.slice(0, 7));
    tentarDeNovo();
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl">Lançamentos</h1>
        <button type="button" className="botao-primario" disabled={!podeLancar} onClick={abrir}>
          Novo lançamento
        </button>
      </div>

      <BarraDeBusca
        filtros={filtros}
        aoMudar={setFiltros}
        campo={busca}
        desligada={!online || apoio === undefined}
        contas={apoio?.contas ?? []}
        categorias={apoio?.categorias ?? []}
      />

      {/* Com período escolhido nos filtros, o mês não vale. */}
      {!aplicados.de && !aplicados.ate && <SeletorDeMes mes={mes} aoMudar={setMes} />}

      {!online && <Aviso>Sem internet. Mostrando os lançamentos salvos.</Aviso>}
      <div className={aviso.texto ? "mt-3 flex flex-wrap items-center gap-3" : "sr-only"}>
        <p role="status">{aviso.texto}</p>
        {aviso.desfazer && (
          <button type="button" className="botao" disabled={!online} onClick={aviso.desfazer}>
            Desfazer
          </button>
        )}
      </div>

      {contas.estado === "falha" || categorias.estado === "falha" ? (
        <Falha aoTentarDeNovo={tentarDeNovo} />
      ) : apoio === undefined ? (
        <Carregando />
      ) : (
        <LancamentosDoMes
          key={`${url}-${revisao}-${enviadas}`}
          url={url}
          filtros={descreverFiltros(aplicados, apoio.contas, apoio.categorias)}
          aoLimpar={() => setFiltros(SEM_FILTROS)}
          contas={apoio.contas}
          categorias={apoio.categorias}
          alterados={alterados}
          acoes={acoes}
          aoTentarDeNovo={tentarDeNovo}
          abrirId={abrirId}
          aoAbrir={jaAbriu}
        />
      )}

      {lancando && apoio !== undefined && (
        <FormularioLancamento
          contas={apoio.contas}
          categorias={apoio.categorias}
          aoFechar={() => setLancando(false)}
          aoSalvar={salvou}
        />
      )}

      {aberto && apoio !== undefined && (
        <DetalheLancamento
          lancamento={aberto}
          contas={apoio.contas}
          categorias={apoio.categorias}
          aoFechar={() => setAberto(undefined)}
          aoSalvar={salvou}
          aoPagar={acoes.pagar}
          aoCancelar={acoes.cancelar}
          aoEncerrarRepeticao={(item) => void encerrarRepeticao(item)}
          aoMudarAnexos={(item, anexos) => mostrar({ ...item, anexos })}
          aoDesfazerPagamento={(item) =>
            void mudarEAvisar("Pagamento desfeito.", [item.id, "DELETE"])
          }
          aoReativar={(item) =>
            void mudarEAvisar("Lançamento reativado.", [item.id, "PATCH", { estado: "previsto" }])
          }
        />
      )}

      {pagando && apoio !== undefined && (
        <DialogoPagamento
          lancamento={pagando}
          contas={apoio.contas}
          aoFechar={() => setPagando(undefined)}
          aoPagar={(pago) => pagou(pagando, pago)}
        />
      )}
    </>
  );
}
