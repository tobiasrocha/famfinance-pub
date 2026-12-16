/** FFN-T08 — relatórios do mês: por categoria (B-043), evolução de 12 meses e saldos (B-044), fluxo projetado (B-045). */
import {
  hojeEmSaoPaulo,
  type RelatorioCategoriaOrcamento,
  type RelatorioEvolucao,
  type RelatorioFluxoProjetado,
  type RelatorioSaldos,
} from "@famfinance/core";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { SeletorDeMes } from "../../componentes/SeletorDeMes";

import { GraficoCategorias } from "./GraficoCategorias";
import { GraficoEvolucao } from "./GraficoEvolucao";
import { GraficoFluxo } from "./GraficoFluxo";
import { GraficoSaldos } from "./GraficoSaldos";
import {
  baixarCsv,
  nomeDoCsv,
  tabelaCategorias,
  tabelaEvolucao,
  tabelaFluxo,
  tabelaSaldos,
  type Tabela,
} from "./csv";

const ABAS = [
  { id: "categoria", nome: "Por categoria", porMes: true },
  { id: "evolucao", nome: "Evolução 12 meses", porMes: true },
  { id: "saldos", nome: "Saldos", porMes: false },
  { id: "fluxo", nome: "Fluxo projetado", porMes: false },
] as const;
type Aba = (typeof ABAS)[number]["id"];

/** Estados comuns de uma consulta de relatório; `vazio` decide se há o que mostrar. */
function Relatorio<T>({
  url,
  vazio,
  filho,
  online,
  arquivo,
  tabela,
  nome,
  anunciar,
}: {
  nome: string;
  anunciar: (texto: string) => void;
  url: string;
  vazio: (dados: T) => boolean;
  filho: (dados: T) => ReactNode;
  online: boolean;
  /** Nome do CSV e a tabela dele (FFN-T08-CA-03). */
  arquivo: string;
  tabela: (dados: T) => Tabela;
}) {
  const [revisao, setRevisao] = useState(0);
  const relatorio = useConsulta<T>(url, revisao);
  const negado = relatorio.estado === "falha" && relatorio.status === 403;
  const secao = useRef<HTMLElement>(null);

  useEffect(() => {
    anunciar(relatorio.estado === "ok" ? `Relatório ${nome} carregado.` : "");
  }, [relatorio.estado, url, nome, anunciar]);

  return (
    <section ref={secao} tabIndex={-1} aria-label={`Relatório ${nome}`}>
      {negado && <Aviso alerta>Esta área é só para adultos.</Aviso>}
      {relatorio.estado === "falha" && !negado && (
        <Aviso alerta>
          <p>Não conseguimos gerar o relatório.</p>
          <button
            type="button"
            className="botao mt-2"
            onClick={() => {
              // O botão some ao recarregar: o foco fica no relatório.
              secao.current?.focus();
              setRevisao((n) => n + 1);
            }}
          >
            Tentar de novo
          </button>
        </Aviso>
      )}
      {relatorio.estado === "carregando" && <Carregando />}
      {relatorio.estado === "ok" &&
        (vazio(relatorio.dados) ? (
          <Aviso>Ainda não há dados neste período.</Aviso>
        ) : (
          <>
            <button
              type="button"
              className="botao mt-3"
              disabled={!online}
              onClick={() => {
                baixarCsv(arquivo, tabela(relatorio.dados));
                anunciar("Arquivo CSV gerado.");
              }}
            >
              Exportar CSV
            </button>
            {filho(relatorio.dados)}
          </>
        ))}
    </section>
  );
}

export function PaginaRelatorios() {
  const online = useOnline();
  const [mes, setMes] = useState(() => hojeEmSaoPaulo().slice(0, 7));
  const [aba, setAba] = useState<Aba>("categoria");
  const hoje = hojeEmSaoPaulo().slice(0, 7);
  const [anuncio, setAnuncio] = useState("");

  return (
    <>
      <h1 className="text-3xl">Relatórios</h1>
      <nav aria-label="Tipo de relatório" className="mt-3 flex flex-wrap gap-2">
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={aba === a.id}
            className={aba === a.id ? "botao-primario" : "botao"}
            onClick={() => setAba(a.id)}
          >
            {a.nome}
          </button>
        ))}
      </nav>
      {ABAS.find((a) => a.id === aba)?.porMes === true && (
        <SeletorDeMes mes={mes} aoMudar={setMes} />
      )}
      {!online && <Aviso>Sem internet. Este relatório pode estar desatualizado.</Aviso>}
      {/* Sempre presente: leitor de tela ignora região viva recém-criada. */}
      <p role="status" className="sr-only">
        {anuncio}
      </p>

      {aba === "categoria" && (
        <Relatorio<RelatorioCategoriaOrcamento>
          nome="Por categoria"
          anunciar={setAnuncio}
          url={`/api/v1/relatorios/categoria-orcamento?mes=${mes}`}
          vazio={(d) => d.itens.length === 0}
          filho={(d) => <GraficoCategorias itens={d.itens} />}
          online={online}
          arquivo={nomeDoCsv("categoria", mes)}
          tabela={(d) => tabelaCategorias(d.itens)}
        />
      )}
      {aba === "evolucao" && (
        <Relatorio<RelatorioEvolucao>
          nome="Evolução 12 meses"
          anunciar={setAnuncio}
          url={`/api/v1/relatorios/evolucao-12-meses?mes=${mes}`}
          vazio={(d) => d.meses.length === 0}
          filho={(d) => <GraficoEvolucao meses={d.meses} />}
          online={online}
          arquivo={nomeDoCsv("evolucao-12-meses", mes)}
          tabela={(d) => tabelaEvolucao(d.meses)}
        />
      )}
      {aba === "saldos" && (
        <Relatorio<RelatorioSaldos>
          nome="Saldos"
          anunciar={setAnuncio}
          url="/api/v1/relatorios/saldos"
          vazio={(d) => d.contas.length === 0}
          filho={(d) => <GraficoSaldos relatorio={d} />}
          online={online}
          arquivo={nomeDoCsv("saldos", hoje)}
          tabela={tabelaSaldos}
        />
      )}
      {aba === "fluxo" && (
        <Relatorio<RelatorioFluxoProjetado>
          nome="Fluxo projetado"
          anunciar={setAnuncio}
          url="/api/v1/relatorios/fluxo-projetado"
          vazio={(d) => d.meses.length === 0}
          filho={(d) => <GraficoFluxo relatorio={d} />}
          online={online}
          arquivo={nomeDoCsv("fluxo-projetado", hoje)}
          tabela={(d) => tabelaFluxo(d.meses)}
        />
      )}
    </>
  );
}
