/** FFN-T11 — índice por papel, busca e artigo. */
import { useCallback, useRef, useState } from "react";

import { artigosSalvos, useConsulta, type ResumoArtigo } from "../../api";
import { ArtigoAjuda } from "../../componentes/ajuda/ArtigoAjuda";
import { Aviso, Carregando } from "../../componentes/Estados";
import { Link, navegar, useAtalho } from "../../navegacao";

const INDICE = "/api/v1/ajuda/artigos";

function Grupo(props: { titulo: string; artigos: ResumoArtigo[]; atual: string | undefined }) {
  if (props.artigos.length === 0) return null;
  return (
    <section className="mt-4">
      <h2 className="text-lg">{props.titulo}</h2>
      <ul>
        {props.artigos.map((artigo) => (
          <li key={artigo.slug}>
            <Link
              para={`/ajuda/${artigo.slug}`}
              atual={artigo.slug === props.atual}
              className="link flex min-h-11 items-center aria-[current=page]:font-bold"
            >
              {artigo.titulo}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Indice({ busca, atual }: { busca: string; atual: string | undefined }) {
  const todos = useConsulta<ResumoArtigo[]>(INDICE);
  const filtrado = useConsulta<ResumoArtigo[]>(
    busca ? `${INDICE}?q=${encodeURIComponent(busca)}` : INDICE,
  );

  if (todos.estado === "carregando") return <Carregando />;
  if (todos.estado === "falha") {
    return (
      <Aviso alerta>
        {todos.status === 0
          ? "Sem internet. Não há artigos salvos."
          : "Não conseguimos carregar a ajuda. Tente de novo."}
      </Aviso>
    );
  }

  // Sem rede, a busca olha só os títulos e textos já abertos.
  const semRede = filtrado.estado === "falha" && filtrado.status === 0;
  const resultado = semRede
    ? artigosSalvos().filter((a) =>
        `${a.titulo} ${a.conteudo}`.toLowerCase().includes(busca.toLowerCase()),
      )
    : filtrado.estado === "ok"
      ? filtrado.dados
      : undefined;
  const nada = resultado?.length === 0;
  // Sem resultado, o índice completo continua à mão.
  const lista = nada ? todos.dados : (resultado ?? todos.dados);
  const paraTodos = (artigo: ResumoArtigo) => artigo.papeis.includes("todos");

  return (
    <>
      {(semRede || todos.doCache) && <Aviso>Sem internet. Mostrando artigos salvos.</Aviso>}
      <p aria-live="polite" className={nada ? "mt-4" : "sr-only"}>
        {nada
          ? "Não achamos nada para essa busca."
          : busca && resultado
            ? `${resultado.length} artigo(s) encontrado(s)`
            : ""}
      </p>
      {todos.dados.length === 0 && <Aviso>Ainda não há artigos para você.</Aviso>}
      <Grupo titulo="Para você" artigos={lista.filter((a) => !paraTodos(a))} atual={atual} />
      <Grupo titulo="Para todos" artigos={lista.filter(paraTodos)} atual={atual} />
    </>
  );
}

export function PaginaAjuda({ slug }: { slug: string | undefined }) {
  const campo = useRef<HTMLInputElement>(null);
  const [busca, setBusca] = useState("");
  const [indiceAberto, setIndiceAberto] = useState(false);
  useAtalho(
    "/",
    useCallback(() => campo.current?.focus(), []),
  );

  // Com artigo aberto: no celular só o artigo; no tablet o índice recolhe.
  const classeIndice = slug
    ? `hidden desktop:block ${indiceAberto ? "tablet:block" : ""}`
    : "block";

  return (
    <>
      <h1 className="text-3xl">Ajuda</h1>
      {slug && (
        <div className="mt-3 flex flex-wrap gap-2 desktop:hidden print:hidden">
          <Link para="/ajuda" className="botao tablet:hidden">
            Voltar ao índice
          </Link>
          <button
            type="button"
            className="botao hidden tablet:inline-flex"
            aria-expanded={indiceAberto}
            onClick={() => setIndiceAberto(!indiceAberto)}
          >
            {indiceAberto ? "Ocultar índice" : "Mostrar índice"}
          </button>
        </div>
      )}
      <div className={slug ? "desktop:grid desktop:grid-cols-[18rem_1fr] desktop:gap-8" : ""}>
        <div className={`${classeIndice} print:hidden`}>
          <label className="mt-4 block">
            Buscar na ajuda
            <input
              ref={campo}
              type="search"
              maxLength={100}
              value={busca}
              onChange={(evento) => setBusca(evento.target.value)}
              className="mt-1 block min-h-11 w-full rounded-md border border-border bg-surface px-3"
            />
          </label>
          <Indice busca={busca.trim()} atual={slug} />
        </div>
        {slug && (
          <div className="min-w-0">
            <button
              type="button"
              className="botao mt-4 print:hidden"
              onClick={() => window.print()}
            >
              Imprimir ou salvar PDF
            </button>
            <ArtigoAjuda slug={slug} aoAbrir={(destino) => navegar(`/ajuda/${destino}`)} />
          </div>
        )}
      </div>
    </>
  );
}
