/** Artigo em Markdown (HTML bruto é ignorado) com "Isso ajudou?" (FFN-T11). */
import { useState, type FormEvent } from "react";
import Markdown from "react-markdown";

import { urlArtigo, useConsulta, useOnline, type Artigo } from "../../api";
import { Aviso, Carregando } from "../Estados";

/** Resolve links relativos entre artigos (`../comum/x.md` → `comum/x`). */
function slugDoLink(origem: string, href: string): string | undefined {
  if (/^[a-z]+:/i.test(href) || !href.split("#")[0]?.endsWith(".md")) return undefined;
  return new URL(href, `http://ajuda/${origem}`).pathname.slice(1, -".md".length);
}

export function ArtigoAjuda({ slug, aoAbrir }: { slug: string; aoAbrir: (slug: string) => void }) {
  const consulta = useConsulta<Artigo>(urlArtigo(slug));

  if (consulta.estado === "carregando") return <Carregando />;
  if (consulta.estado === "falha") {
    return (
      <Aviso alerta>
        {consulta.status === 404
          ? "Este artigo não está disponível para você."
          : consulta.status === 0
            ? "Sem internet. Este artigo ainda não foi salvo."
            : "Não conseguimos abrir este artigo."}
      </Aviso>
    );
  }

  return (
    <>
      {consulta.doCache && <Aviso>Sem internet. Mostrando artigos salvos.</Aviso>}
      <article className="artigo">
        <Markdown
          // Um nível abaixo: o h1 é o da tela.
          components={{
            h1: ({ children }) => <h2>{children}</h2>,
            h2: ({ children }) => <h3>{children}</h3>,
            h3: ({ children }) => <h4>{children}</h4>,
            a: ({ href = "", children }) => {
              const destino = slugDoLink(slug, href);
              if (destino === undefined) return <a href={href}>{children}</a>;
              return (
                <a
                  href={`/ajuda/${destino}`}
                  onClick={(evento) => {
                    evento.preventDefault();
                    aoAbrir(destino);
                  }}
                >
                  {children}
                </a>
              );
            },
          }}
        >
          {consulta.dados.conteudo.replace(/^\[CAPTURA:.*\]$/gm, "")}
        </Markdown>
      </article>
      <Feedback key={slug} slug={slug} />
    </>
  );
}

function Feedback({ slug }: { slug: string }) {
  const online = useOnline();
  const [ajudou, setAjudou] = useState<boolean>();
  const [comentario, setComentario] = useState("");
  const [envio, setEnvio] = useState<"enviado" | "erro">();

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const resposta = await fetch("/api/v1/ajuda/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug, ajudou, ...(comentario.trim() && { comentario }) }),
    }).catch(() => undefined);
    setEnvio(resposta?.ok ? "enviado" : "erro");
  }

  if (envio === "enviado") return <Aviso>Obrigado pelo retorno!</Aviso>;

  return (
    <form
      onSubmit={(evento) => void enviar(evento)}
      className="mt-8 border-t border-border pt-4 print:hidden"
    >
      <fieldset disabled={!online}>
        <legend className="mb-2 font-medium">Isso ajudou?</legend>
        <div className="flex gap-2">
          {[true, false].map((valor) => (
            <button
              key={String(valor)}
              type="button"
              className={ajudou === valor ? "botao-primario" : "botao"}
              aria-pressed={ajudou === valor}
              onClick={() => setAjudou(valor)}
            >
              {valor ? "Sim" : "Não"}
            </button>
          ))}
        </div>
        {ajudou !== undefined && (
          <div className="mt-3 space-y-2">
            <label className="block">
              {ajudou ? "Quer comentar? (opcional)" : "O que faltou? (opcional)"}
              <textarea
                className="mt-1 block w-full rounded-md border border-border bg-surface p-2"
                rows={3}
                maxLength={500}
                value={comentario}
                onChange={(evento) => setComentario(evento.target.value)}
                aria-describedby="aviso-comentario"
              />
            </label>
            <p id="aviso-comentario" className="text-sm text-text-muted">
              Não escreva nomes, valores ou outros dados pessoais.
            </p>
            <button type="submit" className="botao-primario">
              Enviar
            </button>
          </div>
        )}
      </fieldset>
      {envio === "erro" && <Aviso alerta>Não foi possível enviar. Tente de novo.</Aviso>}
    </form>
  );
}
