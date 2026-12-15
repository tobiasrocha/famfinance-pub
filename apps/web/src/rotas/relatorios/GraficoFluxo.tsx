/** FFN-T08-CA-02 / CA-12 / CA-15 — fluxo de caixa projetado em barras e tabela equivalente (FFN-B-045). */
import { formatarReais, type RelatorioFluxoProjetado } from "@famfinance/core";

import { nomeDoMes } from "../lancamentos/tipos";

import { maximoAbsoluto, posicaoNaEscala } from "./escala";

type Mes = RelatorioFluxoProjetado["meses"][number];

const negativo = (m: Mes) => m.saldoCentavos < 0;
const semMovimento = (meses: Mes[]) =>
  meses.every((m) => m.receitasCentavos === 0 && m.despesasCentavos === 0);

/** Ex.: "6 meses, de Dezembro de 2026 a Maio de 2027; saldo negativo em 1 mês". */
export function descricaoDoFluxo(meses: Mes[]): string {
  const primeiro = meses[0];
  const ultimo = meses[meses.length - 1];
  if (primeiro === undefined || ultimo === undefined) return "";
  const base = `${meses.length} meses, de ${nomeDoMes(primeiro.mes)} a ${nomeDoMes(ultimo.mes)}`;
  const negativos = meses.filter(negativo).length;
  return negativos > 0
    ? `${base}; saldo negativo em ${negativos} ${negativos === 1 ? "mês" : "meses"}`
    : `${base}; saldo sempre positivo`;
}

export function GraficoFluxo({ relatorio }: { relatorio: RelatorioFluxoProjetado }) {
  const { saldoInicialCentavos, meses } = relatorio;
  const maximo = maximoAbsoluto(meses.map((m) => m.saldoCentavos));

  return (
    <>
      <p className="mt-4 text-text-muted">
        Saldo de hoje {formatarReais(saldoInicialCentavos)}. {descricaoDoFluxo(meses)}
      </p>
      {semMovimento(meses) && (
        <p className="mt-2 text-text-muted">Nada previsto para os próximos 6 meses.</p>
      )}
      <ul aria-label="Saldo projetado mês a mês" className="mt-3 grid gap-3 desktop:grid-cols-2">
        {meses.map((m) => (
          <li key={m.mes} className="min-w-0 rounded-md border border-border bg-surface p-3">
            <p className="flex flex-wrap justify-between gap-x-3">
              <span className="font-medium">{nomeDoMes(m.mes)}</span>
              <span>{formatarReais(m.saldoCentavos)}</span>
            </p>
            <div
              role="img"
              aria-label={`${nomeDoMes(m.mes)}: ${formatarReais(m.saldoCentavos)}${negativo(m) ? ", saldo negativo" : ""}`}
              className="mt-2 h-4 rounded-full bg-border/30"
            >
              <div
                className={`h-full rounded-full ${negativo(m) ? "bg-error" : "bg-primary"}`}
                style={{ width: `${posicaoNaEscala(Math.abs(m.saldoCentavos), maximo)}%` }}
              />
            </div>
            {negativo(m) && (
              <p className="mt-1 font-medium text-error">
                <span aria-hidden="true">✕ </span>saldo negativo
              </p>
            )}
          </li>
        ))}
      </ul>

      <div
        role="region"
        aria-label="Tabela do fluxo de caixa projetado"
        tabIndex={0}
        className="mt-6 overflow-x-auto"
      >
        <table className="w-full min-w-[32rem] border-collapse text-left">
          <caption className="pb-2 text-left font-medium">
            Fluxo de caixa projetado dos próximos 6 meses
          </caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-2 pr-3">
                Mês
              </th>
              <th scope="col" className="py-2 pr-3 text-right">
                Receitas
              </th>
              <th scope="col" className="py-2 pr-3 text-right">
                Despesas
              </th>
              <th scope="col" className="py-2 pr-3 text-right">
                Saldo
              </th>
              <th scope="col" className="py-2">
                Situação
              </th>
            </tr>
          </thead>
          <tbody>
            {meses.map((m) => (
              <tr key={m.mes} className="border-b border-border/50">
                <th scope="row" className="py-2 pr-3 font-normal">
                  {nomeDoMes(m.mes)}
                </th>
                <td className="py-2 pr-3 text-right">{formatarReais(m.receitasCentavos)}</td>
                <td className="py-2 pr-3 text-right">{formatarReais(m.despesasCentavos)}</td>
                <td className="py-2 pr-3 text-right">{formatarReais(m.saldoCentavos)}</td>
                <td className={`py-2 ${negativo(m) ? "font-medium text-error" : ""}`}>
                  {negativo(m) ? (
                    <>
                      <span aria-hidden="true">✕ </span>saldo negativo
                    </>
                  ) : (
                    "Sem alerta"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
