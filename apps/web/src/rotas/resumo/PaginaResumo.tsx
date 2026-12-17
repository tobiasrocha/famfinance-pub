/** FFN-T09 — tela inicial do filho e pré-visualização do adulto; somente leitura (FFN-B-033). */
import { formatarReais } from "@famfinance/core";
import { useEffect, useRef, useState } from "react";

import { useConsulta, useOnline, type Consulta } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";

interface Resumo {
  mes: string;
  valorPoupadoCentavos: number;
  percentual: number | null;
  metaPoupancaPercentual: number | null;
  metas: { nome: string; progressoPercentual: number; atingida: boolean }[];
  dica: string;
}

/** Linguagem simples: sem os centavos quando o valor é redondo. */
const reais = (centavos: number) => formatarReais(centavos).replace(/,00$/, "");

const CARTAO = "min-w-0 rounded-md border border-border bg-surface p-4";

const semNovidades = (r: Resumo) =>
  r.metas.length === 0 && r.valorPoupadoCentavos === 0 && r.percentual === null;

function Cartoes({ resumo }: { resumo: Resumo }) {
  const { valorPoupadoCentavos: poupado, percentual, metaPoupancaPercentual: meta } = resumo;
  return (
    <div className="mt-4 grid items-start gap-3 tablet:grid-cols-2 desktop:grid-cols-1">
      <section aria-labelledby="titulo-poupado" className={CARTAO}>
        <h2 id="titulo-poupado" className="text-lg">
          Quanto a família poupou no mês
        </h2>
        {poupado < 0 ? (
          <p className="mt-2 text-xl font-semibold">
            Este mês a família usou {reais(-poupado)} das reservas
          </p>
        ) : (
          <p className="mt-2 text-3xl font-semibold wrap-anywhere">
            {reais(poupado)}
            {percentual !== null && ` (${percentual}%)`}
          </p>
        )}
        {meta !== null && <p className="mt-2 text-text-muted">Meta da família: {meta}%</p>}
      </section>
      {resumo.metas.length > 0 && (
        <section aria-labelledby="titulo-metas-resumo" className={CARTAO}>
          <h2 id="titulo-metas-resumo" className="text-lg">
            Metas
          </h2>
          <ul role="list" className="mt-2 space-y-4">
            {resumo.metas.map((item, indice) => (
              // O contrato não traz id e nomes podem se repetir.
              <li key={indice}>
                <p className="flex justify-between gap-3">
                  <span className="min-w-0 font-medium wrap-anywhere">{item.nome}</span>
                  <span>{item.progressoPercentual}%</span>
                </p>
                <div
                  role="progressbar"
                  aria-label={`Progresso de ${item.nome}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={item.progressoPercentual}
                  aria-valuetext={`${item.progressoPercentual}%`}
                  className="mt-1 h-3 overflow-hidden rounded-full bg-border/30"
                >
                  <div
                    className={`h-full ${item.atingida ? "bg-success" : "bg-primary"}`}
                    style={{ width: `${item.progressoPercentual}%` }}
                  />
                </div>
                {item.atingida && (
                  <p className="mt-1 font-medium text-success">
                    <span aria-hidden="true">✓ </span>meta atingida
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className={`${CARTAO} tablet:col-span-2 desktop:col-span-1`}>Dica: {resumo.dica}</p>
    </div>
  );
}

export function PaginaResumo() {
  const online = useOnline();
  const [revisao, setRevisao] = useState(0);
  // A volta da internet também busca de novo, para o aviso de cópia não ficar na tela.
  const consulta = useConsulta<Resumo>("/api/v1/resumo-familiar", revisao * 2 + Number(online));
  /** O resultado que estava na tela quando se pediu para tentar de novo. */
  const [anterior, setAnterior] = useState<Consulta<Resumo>>();
  const titulo = useRef<HTMLHeadingElement>(null);
  const tentando = anterior === consulta;

  // O botão some no sucesso: o foco vai para o título (WCAG 2.4.3).
  useEffect(() => {
    if (anterior && consulta.estado === "ok") {
      setAnterior(undefined);
      titulo.current?.focus();
    }
  }, [anterior, consulta]);

  const tentarDeNovo = () => {
    if (tentando) return;
    setAnterior(consulta);
    setRevisao((n) => n + 1);
  };

  return (
    <div className="desktop:mx-auto desktop:max-w-xl">
      <h1 ref={titulo} tabIndex={-1} className="text-3xl">
        Resumo
      </h1>
      <p className="mt-1 text-lg">Oi!</p>

      {consulta.estado === "carregando" && <Carregando />}
      {consulta.estado === "falha" &&
        (consulta.status === 403 ? (
          <Aviso alerta>Você não tem acesso a esta área.</Aviso>
        ) : (
          <Aviso alerta>
            <p>Não conseguimos carregar agora.</p>
            <button
              type="button"
              className="botao mt-2"
              aria-disabled={tentando}
              onClick={tentarDeNovo}
            >
              Tentar de novo
            </button>
          </Aviso>
        ))}
      {consulta.estado === "ok" && (
        <>
          {(consulta.doCache || !online) && <Aviso>Sem internet. Mostrando o último resumo.</Aviso>}
          {semNovidades(consulta.dados) ? (
            <Aviso>Ainda não há novidades por aqui.</Aviso>
          ) : (
            <Cartoes resumo={consulta.dados} />
          )}
        </>
      )}
    </div>
  );
}
