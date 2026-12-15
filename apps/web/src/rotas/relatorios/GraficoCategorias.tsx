/** FFN-T08 — barras "bullet" (gasto preenchido, limite como marca) e tabela equivalente (FFN-B-043). */
import { formatarReais, type RelatorioCategoriaOrcamento } from "@famfinance/core";

import { faixaDoConsumo, type Faixa } from "../orcamento/faixa";

import { maximoDaEscala, posicaoNaEscala } from "./escala";

type Item = RelatorioCategoriaOrcamento["itens"][number];

export const SITUACAO: Record<Faixa, { icone: string; texto: string; classe: string }> = {
  ok: { icone: "✓", texto: "dentro do limite", classe: "text-success" },
  "sem-limite": { icone: "", texto: "sem limite", classe: "text-text-muted" },
  perto: { icone: "⚠", texto: "perto do limite", classe: "text-warning" },
  estourou: { icone: "✕", texto: "estourou", classe: "text-error" },
};
const PREENCHIMENTO: Record<Faixa, string> = {
  ok: "bg-primary",
  "sem-limite": "bg-primary",
  perto: "bg-warning",
  estourou: "bg-error",
};
const TOP_NO_CELULAR = 5;

const faixaDe = (i: Item) => faixaDoConsumo(i.gastoCentavos, i.limiteCentavos);

function rotuloDaBarra(i: Item): string {
  const faixa = faixaDe(i);
  if (i.limiteCentavos === null) return `${i.nome}: ${formatarReais(i.gastoCentavos)}, sem limite`;
  const partes = [
    `${i.nome}: ${formatarReais(i.gastoCentavos)} de ${formatarReais(i.limiteCentavos)}`,
  ];
  if (i.percentual !== null) partes.push(`${i.percentual}%`);
  if (faixa === "perto" || faixa === "estourou") partes.push(SITUACAO[faixa].texto);
  return partes.join(", ");
}

/** Ex.: "3 categorias; 1 perto do limite; 1 acima do limite". */
export function descricaoDoGrafico(itens: Item[]): string {
  const faixas = itens.map(faixaDe);
  const perto = faixas.filter((f) => f === "perto").length;
  const acima = faixas.filter((f) => f === "estourou").length;
  const partes = [`${itens.length} ${itens.length === 1 ? "categoria" : "categorias"}`];
  if (perto > 0) partes.push(`${perto} perto do limite`);
  if (acima > 0) partes.push(`${acima} acima do limite`);
  return partes.join("; ");
}

function Situacao({ faixa }: { faixa: Faixa }) {
  const { icone, texto, classe } = SITUACAO[faixa];
  return (
    <span className={`font-medium ${classe}`}>
      {icone !== "" && <span aria-hidden="true">{icone} </span>}
      {texto}
    </span>
  );
}

export function GraficoCategorias({ itens }: { itens: Item[] }) {
  const maximo = maximoDaEscala(itens);

  return (
    <>
      <p className="mt-4 text-text-muted">{descricaoDoGrafico(itens)}</p>
      <ul aria-label="Gastos por categoria" className="mt-3 grid gap-3">
        {itens.map((i, posicao) => {
          const faixa = faixaDe(i);
          const gasto = posicaoNaEscala(i.gastoCentavos, maximo);
          return (
            <li
              key={i.categoriaId}
              className={`min-w-0 rounded-md border border-border bg-surface p-3 ${
                posicao >= TOP_NO_CELULAR ? "hidden tablet:block" : ""
              }`}
            >
              <p className="flex flex-wrap justify-between gap-x-3">
                <span className="wrap-break-word font-medium">{i.nome}</span>
                <span>
                  {formatarReais(i.gastoCentavos)}
                  {i.limiteCentavos !== null && ` de ${formatarReais(i.limiteCentavos)}`}
                </span>
              </p>
              <div
                role="img"
                aria-label={rotuloDaBarra(i)}
                className="relative mt-2 h-4 rounded-full bg-border/30"
              >
                <div
                  className={`h-full rounded-full ${PREENCHIMENTO[faixa]}`}
                  style={{ width: `${gasto}%` }}
                />
                {i.limiteCentavos !== null && (
                  <div
                    className="absolute -top-1 -bottom-1 w-1 -translate-x-1/2 bg-text"
                    style={{ left: `${posicaoNaEscala(i.limiteCentavos, maximo)}%` }}
                  />
                )}
              </div>
              {(faixa === "perto" || faixa === "estourou") && (
                <p className="mt-1">
                  <Situacao faixa={faixa} />
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div
        role="region"
        aria-label="Tabela de despesas por categoria"
        tabIndex={0}
        className="mt-6 overflow-x-auto"
      >
        <table className="w-full min-w-[32rem] border-collapse text-left">
          <caption className="pb-2 text-left font-medium">Despesas por categoria e limite</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-2 pr-3">
                Categoria
              </th>
              <th scope="col" className="py-2 pr-3 text-right">
                Gasto
              </th>
              <th scope="col" className="py-2 pr-3 text-right">
                Limite
              </th>
              <th scope="col" className="py-2 pr-3 text-right">
                %
              </th>
              <th scope="col" className="py-2">
                Situação
              </th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.categoriaId} className="border-b border-border/50">
                <th scope="row" className="py-2 pr-3 font-normal">
                  {i.nome}
                  {i.arquivada && <span className="text-text-muted"> (arquivada)</span>}
                </th>
                <td className="py-2 pr-3 text-right">{formatarReais(i.gastoCentavos)}</td>
                <td className="py-2 pr-3 text-right">
                  {i.limiteCentavos === null ? "—" : formatarReais(i.limiteCentavos)}
                </td>
                <td className="py-2 pr-3 text-right">
                  {i.percentual === null ? "—" : `${i.percentual}%`}
                </td>
                <td className="py-2">
                  <Situacao faixa={faixaDe(i)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
