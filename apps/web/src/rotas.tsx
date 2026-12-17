/** Telas, menu e artigo de ajuda de cada caminho (FFN-12). Telas de finanças são de adultos;
 * o filho só tem o resumo (FFN-T09). */
import { Aviso } from "./componentes/Estados";
import { Link } from "./navegacao";
import { EsteAparelho } from "./rotas/configuracoes/EsteAparelho";
import { PaginaConfiguracoes } from "./rotas/configuracoes/PaginaConfiguracoes";
import { PaginaContas } from "./rotas/contas/PaginaContas";
import { PaginaLancamentos } from "./rotas/lancamentos/PaginaLancamentos";
import { PaginaOrcamento } from "./rotas/orcamento/PaginaOrcamento";
import { PaginaPainel } from "./rotas/painel/PaginaPainel";
import { PaginaRelatorios } from "./rotas/relatorios/PaginaRelatorios";
import { PaginaResumo } from "./rotas/resumo/PaginaResumo";

export interface ItemDeMenu {
  para: string;
  titulo: string;
  atual: boolean;
  /** Só na barra do celular, ou só no menu lateral. */
  onde?: "celular" | "lateral";
}

export function itensDoMenu(caminho: string, papel: string, comAjuda: boolean): ItemDeMenu[] {
  const adulto = papel !== "filho";
  const em = (raiz: string) => caminho === raiz || caminho.startsWith(`${raiz}/`);
  const ajuda = { para: "/ajuda", titulo: "Ajuda", atual: em("/ajuda") };
  const configuracoes = {
    para: "/configuracoes",
    titulo: "Configurações",
    atual: em("/configuracoes"),
  };
  if (!adulto) {
    return [
      { para: "/", titulo: "Resumo", atual: caminho === "/" },
      configuracoes,
      ...(comAjuda ? [ajuda] : []),
    ];
  }
  return [
    { para: "/", titulo: "Painel", atual: caminho === "/" },
    { para: "/lancamentos", titulo: "Lançamentos", atual: em("/lancamentos") },
    { para: "/contas", titulo: "Contas", atual: em("/contas"), onde: "lateral" },
    { para: "/orcamento", titulo: "Orçamento", atual: em("/orcamento"), onde: "lateral" },
    { para: "/relatorios", titulo: "Relatórios", atual: em("/relatorios"), onde: "lateral" },
    { ...configuracoes, onde: "lateral" as const },
    ...(comAjuda ? [{ ...ajuda, onde: "lateral" as const }] : []),
    {
      para: "/mais",
      titulo: "Mais",
      atual:
        em("/mais") ||
        em("/contas") ||
        em("/orcamento") ||
        em("/relatorios") ||
        em("/configuracoes") ||
        em("/ajuda"),
      onde: "celular",
    },
  ];
}

export function artigoDaTela(caminho: string, papel: string): string {
  if (caminho.startsWith("/ajuda")) return "comum/primeiros-passos";
  if (papel === "filho") return "filho/guia";
  if (caminho === "/configuracoes" && papel === "administrador") return "administrador/guia";
  if (caminho === "/orcamento" || caminho === "/resumo") return "adulto/orcamento-e-metas";
  return caminho === "/lancamentos" ? "adulto/lancar-despesa" : "adulto/guia";
}

const TITULOS: Record<string, string> = {
  "/lancamentos": "Lançamentos",
  "/contas": "Contas",
  "/orcamento": "Orçamento",
  "/relatorios": "Relatórios",
  "/mais": "Mais",
};

export function Tela(props: {
  caminho: string;
  papel: string;
  usuarioId: string;
  comAjuda: boolean;
}) {
  const { caminho, papel, comAjuda } = props;
  const adulto = papel !== "filho";
  const administrador = papel === "administrador";

  if (caminho === "/" && adulto) return <PaginaPainel />;
  // Em "/resumo", a pré-visualização do adulto.
  if (caminho === "/" || caminho === "/resumo") return <PaginaResumo />;

  if (caminho === "/contas" && adulto) return <PaginaContas />;
  if (caminho === "/orcamento" && adulto) return <PaginaOrcamento />;
  if (caminho === "/relatorios" && adulto) return <PaginaRelatorios />;
  if (caminho === "/lancamentos" && adulto) return <PaginaLancamentos />;
  if (caminho === "/configuracoes") {
    if (administrador) return <PaginaConfiguracoes usuarioId={props.usuarioId} />;
    // Adulto e filho só têm a seção "Este aparelho"; o resto é do administrador.
    return (
      <>
        <h1 className="text-3xl">Configurações</h1>
        <EsteAparelho />
      </>
    );
  }

  const titulo = TITULOS[caminho];
  if (titulo === undefined) {
    return (
      <>
        <h1 className="text-3xl">Página não encontrada</h1>
        <p className="mt-2">
          <Link para="/" className="link">
            Voltar ao início
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-3xl">{titulo}</h1>
      {!adulto ? (
        <Aviso>Esta área é só para adultos.</Aviso>
      ) : (
        <ul className="mt-4 space-y-2">
          <li>
            <Link para="/contas" className="botao w-full">
              Contas
            </Link>
          </li>
          <li>
            <Link para="/orcamento" className="botao w-full">
              Orçamento
            </Link>
          </li>
          <li>
            <Link para="/relatorios" className="botao w-full">
              Relatórios
            </Link>
          </li>
          <li>
            <Link para="/configuracoes" className="botao w-full">
              Configurações
            </Link>
          </li>
          {comAjuda && (
            <li>
              <Link para="/ajuda" className="botao w-full">
                Ajuda
              </Link>
            </li>
          )}
        </ul>
      )}
    </>
  );
}
