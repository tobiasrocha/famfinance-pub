/** Casca do app: cabeçalho, menu (barra inferior no celular, lateral nos demais) e rotas. */
import logoEscuro from "../../../assets/marca/famfinance-logo-dark-sem-subtitulo-transparent.png";
import logoClaro from "../../../assets/marca/famfinance-logo-light-sem-subtitulo-transparent.png";
import { useState } from "react";

import { ENTRAR_COM_GOOGLE, useConsulta, useOnline, type Eu } from "./api";
import { BotaoAjudaContextual } from "./componentes/ajuda/BotaoAjudaContextual";
import { Aviso, Carregando } from "./componentes/Estados";
import { LimiteDeErro } from "./componentes/LimiteDeErro";
import { Link, useCaminho } from "./navegacao";
import { FilaNoAparelho } from "./offline/FilaNoAparelho";
import { artigoDaTela, itensDoMenu, Tela } from "./rotas";
import { AguardandoAutorizacao } from "./rotas/acesso/AguardandoAutorizacao";
import { EntreComGoogle } from "./rotas/acesso/EntreComGoogle";
import { PaginaAjuda } from "./rotas/ajuda/PaginaAjuda";
import { AvisoDeEnvio } from "./rotas/lancar/AvisoDeEnvio";

function Mensagem({ texto }: { texto: string }) {
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="text-3xl">FamFinance</h1>
      <Aviso alerta>{texto}</Aviso>
    </main>
  );
}

export function App() {
  const caminho = useCaminho();
  const [revisaoEu, setRevisaoEu] = useState(0);
  const eu = useConsulta<Eu>("/api/v1/eu", revisaoEu);
  const online = useOnline();

  if (eu.estado === "carregando") {
    return (
      <main className="p-4">
        <Carregando />
      </main>
    );
  }
  if (eu.estado === "falha" && eu.status === 403 && eu.codigo === ENTRAR_COM_GOOGLE) {
    return <EntreComGoogle online={online} />;
  }
  if (eu.estado === "falha") {
    return (
      <Mensagem
        texto={
          eu.status === 401
            ? "Sua sessão expirou. Recarregue a página para entrar de novo."
            : eu.status === 0
              ? "Sem internet. Conecte-se e recarregue a página."
              : "Não conseguimos abrir o FamFinance. Tente de novo."
        }
      />
    );
  }
  if (eu.dados.semCadastro) {
    return (
      <AguardandoAutorizacao
        inicial={eu.dados.solicitacao}
        online={online}
        aoRecarregarEu={() => setRevisaoEu((n) => n + 1)}
      />
    );
  }

  const { usuarioId, papel, flags } = eu.dados;
  const comAjuda = flags.includes("help_center_enabled");
  const emAjuda = caminho === "/ajuda" || caminho.startsWith("/ajuda/");
  const adulto = papel !== "filho";
  const menu = itensDoMenu(caminho, papel, comAjuda);

  return (
    <div className="min-h-dvh pb-16 tablet:pb-0">
      <a href="#conteudo" className="botao sr-only focus:not-sr-only focus:absolute">
        Ir para o conteúdo
      </a>
      <header className="flex items-center justify-between gap-4 border-b border-border bg-surface px-4 py-2 print:hidden">
        <picture>
          <source srcSet={logoEscuro} media="(prefers-color-scheme: dark)" />
          <img src={logoClaro} alt="FamFinance" className="h-8 w-auto" />
        </picture>
        {comAjuda && <BotaoAjudaContextual key={caminho} slug={artigoDaTela(caminho, papel)} />}
      </header>
      <div className="tablet:flex">
        <nav
          aria-label="Principal"
          className="fixed inset-x-0 bottom-0 border-t border-border bg-surface tablet:static tablet:w-40 tablet:shrink-0 tablet:border-t-0 print:hidden"
        >
          <ul className="flex tablet:flex-col tablet:p-2">
            {menu.map((item) => (
              <li
                key={item.para}
                className={`flex-1 ${item.onde === "lateral" ? "hidden tablet:block" : ""} ${item.onde === "celular" ? "tablet:hidden" : ""}`}
              >
                <Link
                  para={item.para}
                  atual={item.atual}
                  className="flex min-h-12 items-center justify-center rounded-md px-3 aria-[current=page]:font-bold aria-[current=page]:text-primary aria-[current=page]:underline tablet:justify-start"
                >
                  {item.titulo}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <main id="conteudo" className="mx-auto w-full max-w-5xl min-w-0 p-4">
          {adulto && <FilaNoAparelho usuarioId={usuarioId} />}
          <LimiteDeErro caminho={caminho}>
            {emAjuda ? (
              comAjuda ? (
                <PaginaAjuda slug={caminho.slice("/ajuda/".length) || undefined} />
              ) : (
                <>
                  <h1 className="text-3xl">Ajuda</h1>
                  <Aviso>A Central de Ajuda está desligada. Fale com o administrador.</Aviso>
                </>
              )
            ) : (
              <Tela caminho={caminho} papel={papel} usuarioId={usuarioId} comAjuda={comAjuda} />
            )}
          </LimiteDeErro>
        </main>
      </div>
      {adulto && <AvisoDeEnvio />}
    </div>
  );
}
