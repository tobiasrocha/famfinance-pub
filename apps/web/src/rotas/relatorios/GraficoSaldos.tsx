/** FFN-T08-CA-11 / CA-12 — saldos por conta em barras e tabela equivalente (FFN-B-044). */
import { formatarReais, type RelatorioSaldos } from "@famfinance/core";

import { maximoAbsoluto, posicaoNaEscala } from "./escala";

const TIPO: Record<string, string> = {
  corrente: "Conta corrente",
  cartao: "Cartão",
  investimento: "Investimento",
  cofrinho: "Cofrinho",
  cofre_fisico: "Cofre físico",
};
export const nomeDoTipo = (tipo: string) => TIPO[tipo] ?? tipo;

export function descricaoDosSaldos({ contas, totalCentavos }: RelatorioSaldos): string {
  return `${contas.length} ${contas.length === 1 ? "conta" : "contas"}; total ${formatarReais(totalCentavos)}`;
}

export function GraficoSaldos({ relatorio }: { relatorio: RelatorioSaldos }) {
  const { contas, totalCentavos } = relatorio;
  const maximo = maximoAbsoluto(contas.map((c) => c.saldoCentavos));

  return (
    <>
      <p className="mt-4 text-text-muted">{descricaoDosSaldos(relatorio)}</p>
      <ul aria-label="Saldo por conta" className="mt-3 grid gap-3">
        {contas.map((c) => (
          <li key={c.id} className="min-w-0 rounded-md border border-border bg-surface p-3">
            <p className="flex flex-wrap justify-between gap-x-3">
              <span className="wrap-break-word font-medium">{c.nome}</span>
              <span>{formatarReais(c.saldoCentavos)}</span>
            </p>
            <div
              role="img"
              aria-label={`${c.nome}: ${formatarReais(c.saldoCentavos)}${c.saldoCentavos < 0 ? ", negativo" : ""}`}
              className="mt-2 h-4 rounded-full bg-border/30"
            >
              <div
                className={`h-full rounded-full ${c.saldoCentavos < 0 ? "bg-error" : "bg-primary"}`}
                style={{ width: `${posicaoNaEscala(Math.abs(c.saldoCentavos), maximo)}%` }}
              />
            </div>
            {c.saldoCentavos < 0 && (
              <p className="mt-1 font-medium text-error">
                <span aria-hidden="true">✕ </span>negativo
              </p>
            )}
          </li>
        ))}
      </ul>

      <div
        role="region"
        aria-label="Tabela de saldos por conta"
        tabIndex={0}
        className="mt-6 overflow-x-auto"
      >
        <table className="w-full min-w-[24rem] border-collapse text-left">
          <caption className="pb-2 text-left font-medium">Saldo atual de cada conta</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-2 pr-3">
                Conta
              </th>
              <th scope="col" className="py-2 pr-3">
                Tipo
              </th>
              <th scope="col" className="py-2 text-right">
                Saldo
              </th>
            </tr>
          </thead>
          <tbody>
            {contas.map((c) => (
              <tr key={c.id} className="border-b border-border/50">
                <th scope="row" className="py-2 pr-3 font-normal">
                  {c.nome}
                </th>
                <td className="py-2 pr-3">{nomeDoTipo(c.tipo)}</td>
                <td className="py-2 text-right">{formatarReais(c.saldoCentavos)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2} className="py-2 pr-3 text-left">
                Total
              </th>
              <td className="py-2 text-right font-medium">{formatarReais(totalCentavos)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
