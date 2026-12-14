/**
 * FFN-T10 — "Este aparelho": sair e apagar as cópias, a fila e a última conta (FFN-RF-033).
 * Estados: inicial, confirmando, carregando (enviando a fila e apagando), pendências, erro
 * e sucesso (aria-live), com aviso de offline. Sem permissão não se aplica: vale para todo membro.
 */
import { useEffect, useRef } from "react";

import { Carregando } from "../../componentes/Estados";
import { AVISO_SEM_ARMAZENAMENTO } from "../../offline/armazenamento";

export type Fase =
  | { tipo: "inicial" }
  | { tipo: "confirmando" }
  | { tipo: "enviando" }
  | { tipo: "apagando" }
  | { tipo: "pendencias"; n: number }
  | { tipo: "erro" }
  | { tipo: "apagado" }
  | { tipo: "apagado-offline" }
  | { tipo: "indisponivel" };

export interface PropsCartaoAparelho {
  fase: Fase;
  online: boolean;
  aoPedir: () => void;
  aoConfirmar: () => void;
  aoCancelar: () => void;
  aoApagarMesmoAssim: () => void;
}

const TITULOS: Record<Fase["tipo"], string> = {
  inicial: "Este aparelho",
  confirmando: "Apagar os dados deste aparelho?",
  enviando: "Enviando as despesas",
  apagando: "Apagando os dados",
  pendencias: "Despesas não enviadas",
  erro: "Não foi possível apagar",
  apagado: "Dados apagados",
  "apagado-offline": "Dados apagados",
  indisponivel: "Armazenamento indisponível",
};

const MENSAGEM_OFFLINE =
  "Dados apagados. Ao voltar a ter internet, toque em Sair de novo para encerrar a sessão.";

const textoPendencias = (n: number) =>
  n === 1 ? "1 despesa ainda não foi enviada" : `${n} despesas ainda não foram enviadas`;

function Corpo(p: PropsCartaoAparelho) {
  const { fase, online, aoPedir, aoConfirmar, aoCancelar, aoApagarMesmoAssim } = p;
  const botao = "botao w-full tablet:w-auto";
  const perigo = "botao-primario w-full tablet:w-auto";
  const acoes = "flex flex-col gap-2 tablet:flex-row";
  switch (fase.tipo) {
    case "inicial":
    case "erro":
      return (
        <>
          <p>
            Apaga deste aparelho as cópias para uso sem internet, as despesas que ainda não foram
            enviadas e a última conta usada, e encerra a sua sessão.
          </p>
          {fase.tipo === "erro" && (
            <div role="alert" className="rounded-md border border-error p-3">
              <p className="font-medium text-error">
                Erro: não foi possível apagar os dados deste aparelho.
              </p>
              <p className="mt-1">Tente de novo. Se continuar, feche outras abas do app.</p>
            </div>
          )}
          <button type="button" className={`${botao} self-start`} onClick={aoPedir}>
            Sair e apagar dados deste aparelho
          </button>
        </>
      );
    case "confirmando":
      return (
        <>
          <p>Isso apaga as cópias, a fila de despesas e a última conta usada neste aparelho.</p>
          <div className={acoes}>
            <button type="button" className={perigo} onClick={aoConfirmar}>
              Apagar e sair
            </button>
            <button type="button" className={botao} data-seguro onClick={aoCancelar}>
              Cancelar
            </button>
          </div>
        </>
      );
    case "pendencias":
      return (
        <>
          <p className="font-medium">{textoPendencias(fase.n)}</p>
          <p>Se apagar agora, elas se perdem.</p>
          <div className={acoes}>
            <button type="button" className={botao} data-seguro onClick={aoCancelar}>
              Cancelar
            </button>
            <button type="button" className={perigo} onClick={aoApagarMesmoAssim}>
              Apagar mesmo assim
            </button>
          </div>
        </>
      );
    case "enviando":
    case "apagando":
      return <Carregando />;
    case "apagado":
      return <p>Encerrando a sua sessão…</p>;
    case "apagado-offline":
      return null;
    case "indisponivel":
      return online ? <p>Encerrando a sua sessão…</p> : null;
  }
}

export function CartaoEsteAparelho(p: PropsCartaoAparelho) {
  const titulo = TITULOS[p.fase.tipo];
  const h2 = useRef<HTMLHeadingElement>(null);
  const primeira = useRef(true);

  const secao = useRef<HTMLElement>(null);

  // Foco no título do estado seguinte (WCAG 2.4.3); na primeira exibição, o foco é da página.
  // Nas confirmações destrutivas o foco vai ao botão seguro (Cancelar), não ao que apaga.
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const seguro = secao.current?.querySelector<HTMLElement>("[data-seguro]");
    (seguro ?? h2.current)?.focus();
  }, [p.fase.tipo]);

  return (
    <section
      ref={secao}
      aria-labelledby="titulo-aparelho"
      className="mt-4 flex flex-col gap-3 rounded-md border border-border bg-surface p-4 tablet:p-6"
    >
      <h2 id="titulo-aparelho" ref={h2} tabIndex={-1} className="text-2xl wrap-anywhere">
        {titulo}
      </h2>
      {/* Região sempre montada: o resultado e a perda de conexão são anunciados ao aparecer. */}
      <div role="status" aria-live="polite">
        {p.fase.tipo === "apagado-offline" && (
          <p className="font-medium text-success">{MENSAGEM_OFFLINE}</p>
        )}
        {p.fase.tipo === "indisponivel" && <p className="font-medium">{AVISO_SEM_ARMAZENAMENTO}</p>}
        {!p.online && p.fase.tipo !== "apagado-offline" && p.fase.tipo !== "indisponivel" && (
          <p className="rounded-md border border-border p-3">
            Sem internet. Dá para apagar os dados agora; a sessão só encerra quando a conexão voltar.
          </p>
        )}
      </div>
      <Corpo {...p} />
    </section>
  );
}
