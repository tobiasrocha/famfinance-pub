/** FFN-T08 — despesas por categoria contra o orçamento do mês (FFN-B-043). */
import { hojeEmSaoPaulo, type RelatorioCategoriaOrcamento } from "@famfinance/core";
import { useState } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { SeletorDeMes } from "../../componentes/SeletorDeMes";

import { GraficoCategorias } from "./GraficoCategorias";

export function PaginaRelatorios() {
  const online = useOnline();
  const [mes, setMes] = useState(() => hojeEmSaoPaulo().slice(0, 7));
  const [revisao, setRevisao] = useState(0);
  const relatorio = useConsulta<RelatorioCategoriaOrcamento>(
    `/api/v1/relatorios/categoria-orcamento?mes=${mes}`,
    revisao,
  );
  const negado = relatorio.estado === "falha" && relatorio.status === 403;

  return (
    <>
      <h1 className="text-3xl">Relatórios</h1>
      <SeletorDeMes mes={mes} aoMudar={setMes} />
      {!online && <Aviso>Sem internet. Este relatório pode estar desatualizado.</Aviso>}

      {negado && <Aviso alerta>Esta área é só para adultos.</Aviso>}
      {relatorio.estado === "falha" && !negado && (
        <Aviso alerta>
          <p>Não conseguimos gerar o relatório.</p>
          <button type="button" className="botao mt-2" onClick={() => setRevisao((n) => n + 1)}>
            Tentar de novo
          </button>
        </Aviso>
      )}
      {relatorio.estado === "carregando" && <Carregando />}
      {relatorio.estado === "ok" &&
        (relatorio.dados.itens.length === 0 ? (
          <Aviso>Ainda não há dados neste período.</Aviso>
        ) : (
          <GraficoCategorias itens={relatorio.dados.itens} />
        ))}
    </>
  );
}
