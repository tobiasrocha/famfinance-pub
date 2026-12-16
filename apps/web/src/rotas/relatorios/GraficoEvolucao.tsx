/** FFN-T08-CA-10 / CA-12 — evolução de 12 meses em barras e tabela equivalente (FFN-B-044). */
import { formatarReais, type RelatorioEvolucao } from "@famfinance/core";

import { nomeDoMes } from "../lancamentos/tipos";

import { maximoAbsoluto, posicaoNaEscala } from "./escala";

type Mes = RelatorioEvolucao["meses"][number];

const SERIES = [
  { chave: "receitasCentavos", nome: "Receitas", classe: "bg-success" },
  { chave: "despesasCentavos", nome: "Despesas", classe: "bg-warning" },
  { chave: "poupadoCentavos", nome: "Poupado", classe: "bg-primary" },
] as const;

/** Ex.: "12 meses, de Janeiro de 2026 a Dezembro de 2026; maior despesa em Março de 2026". */
export function descricaoDaEvolucao(meses: Mes[]): string {
  const primeiro = meses[0];
  const ultimo = meses[meses.length - 1];
  if (primeiro === undefined || ultimo === undefined) return "";
  const maior = meses.reduce((a, b) => (b.despesasCentavos > a.despesasCentavos ? b : a));
  const base = `${meses.length} meses, de ${nomeDoMes(primeiro.mes)} a ${nomeDoMes(ultimo.mes)}`;
  return maior.despesasCentavos > 0
    ? `${base}; maior despesa em ${nomeDoMes(maior.mes)}`
    : `${base}; sem despesas pagas`;
}

export function GraficoEvolucao({ meses }: { meses: Mes[] }) {
  const maximo = maximoAbsoluto(meses.flatMap((m) => SERIES.map((s) => m[s.chave])));

  return (
    <>
      <p className="mt-4 text-text-muted">{descricaoDaEvolucao(meses)}</p>
      <ul aria-label="Evolução mês a mês" className="mt-3 grid gap-3 desktop:grid-cols-2">
        {meses.map((m) => (
          <li key={m.mes} className="min-w-0 rounded-md border border-border bg-surface p-3">
            <p className="font-medium">{nomeDoMes(m.mes)}</p>
            {SERIES.map((s) => (
              <div key={s.chave} className="mt-2">
                <p className="flex flex-wrap justify-between gap-x-3">
                  <span>{s.nome}</span>
                  <span>{formatarReais(m[s.chave])}</span>
                </p>
                <div
                  role="img"
                  aria-label={`${nomeDoMes(m.mes)}, ${s.nome.toLowerCase()}: ${formatarReais(m[s.chave])}${m[s.chave] < 0 ? ", negativo" : ""}`}
                  className="mt-1 h-3 rounded-full bg-border/30"
                >
                  <div
                    className={`h-full rounded-full ${m[s.chave] < 0 ? "bg-error" : s.classe}`}
                    style={{ width: `${posicaoNaEscala(Math.abs(m[s.chave]), maximo)}%` }}
                  />
                </div>
                {m[s.chave] < 0 && (
                  <p className="mt-1 font-medium text-error">
                    <span aria-hidden="true">✕ </span>negativo
                  </p>
                )}
              </div>
            ))}
          </li>
        ))}
      </ul>

      <div
        role="region"
        aria-label="Tabela da evolução de 12 meses"
        tabIndex={0}
        className="mt-6 overflow-x-auto"
      >
        <table className="w-full min-w-[28rem] border-collapse text-left">
          <caption className="pb-2 text-left font-medium">
            Receitas, despesas e valor poupado por mês
          </caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-2 pr-3">
                Mês
              </th>
              {SERIES.map((s) => (
                <th key={s.chave} scope="col" className="py-2 pr-3 text-right">
                  {s.nome}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {meses.map((m) => (
              <tr key={m.mes} className="border-b border-border/50">
                <th scope="row" className="py-2 pr-3 font-normal">
                  {nomeDoMes(m.mes)}
                </th>
                {SERIES.map((s) => (
                  <td key={s.chave} className="py-2 pr-3 text-right">
                    {formatarReais(m[s.chave])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
