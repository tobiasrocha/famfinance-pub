/** FFN-T08-CA-03 / CA-08 — CSV do relatório exibido, gerado no navegador (FFN-B-046). */
import {
  type RelatorioCategoriaOrcamento,
  type RelatorioEvolucao,
  type RelatorioFluxoProjetado,
  type RelatorioSaldos,
} from "@famfinance/core";

import { nomeDoMes } from "../lancamentos/tipos";
import { faixaDoConsumo } from "../orcamento/faixa";

import { SITUACAO } from "./GraficoCategorias";
import { nomeDoTipo } from "./GraficoSaldos";

/** Texto é neutralizado contra fórmula; `numero` já vem pronto e não é. */
export type Celula = string | { numero: string };
export interface Tabela {
  cabecalho: string[];
  linhas: Celula[][];
}

/** Marca de ordem de bytes: o Excel só reconhece UTF-8 (acentos) com ela. */
const BOM = String.fromCharCode(0xfeff);
const SEPARADOR = ";";
const FIM_DE_LINHA = "\r\n";
/** `=`, `+`, `-` e `@` (também depois de espaços) e tabulação ou CR no início: o Excel lê como fórmula. */
const COMECA_COMO_FORMULA = /^(?: *[=+\-@]|[\t\r])/;

function celula(valor: Celula): string {
  if (typeof valor !== "string") return valor.numero;
  const texto = COMECA_COMO_FORMULA.test(valor) ? `'${valor}` : valor;
  return /[;"\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** UTF-8 com BOM (o Excel acerta os acentos), `;` como separador e CRLF. */
export function montarCsv(cabecalho: string[], linhas: Celula[][]): string {
  const todas = [cabecalho, ...linhas];
  return `${BOM}${todas.map((l) => l.map(celula).join(SEPARADOR)).join(FIM_DE_LINHA)}${FIM_DE_LINHA}`;
}

/** Reais com vírgula, sem `R$` nem separador de milhar: ex.: -40005 vira `-400,05`. */
export function reaisNoCsv(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const modulo = Math.abs(centavos);
  const reais = Math.floor(modulo / 100);
  return `${sinal}${reais},${String(modulo % 100).padStart(2, "0")}`;
}

export const nomeDoCsv = (tipo: string, mes: string): string => `relatorio-${tipo}-${mes}.csv`;

const reais = (centavos: number): Celula => ({ numero: reaisNoCsv(centavos) });

export function tabelaCategorias(itens: RelatorioCategoriaOrcamento["itens"]): Tabela {
  return {
    cabecalho: ["Categoria", "Gasto", "Limite", "%", "Situação"],
    linhas: itens.map((i) => [
      i.arquivada ? `${i.nome} (arquivada)` : i.nome,
      reais(i.gastoCentavos),
      i.limiteCentavos === null ? "" : reais(i.limiteCentavos),
      i.percentual === null ? "" : { numero: String(i.percentual) },
      SITUACAO[faixaDoConsumo(i.gastoCentavos, i.limiteCentavos)].texto,
    ]),
  };
}

export function tabelaEvolucao(meses: RelatorioEvolucao["meses"]): Tabela {
  return {
    cabecalho: ["Mês", "Receitas", "Despesas", "Poupado"],
    linhas: meses.map((m) => [
      nomeDoMes(m.mes),
      reais(m.receitasCentavos),
      reais(m.despesasCentavos),
      reais(m.poupadoCentavos),
    ]),
  };
}

export function tabelaSaldos({ contas, totalCentavos }: RelatorioSaldos): Tabela {
  return {
    cabecalho: ["Conta", "Tipo", "Saldo"],
    linhas: [
      ...contas.map((c): Celula[] => [c.nome, nomeDoTipo(c.tipo), reais(c.saldoCentavos)]),
      ["Total", "", reais(totalCentavos)],
    ],
  };
}

export function tabelaFluxo(meses: RelatorioFluxoProjetado["meses"]): Tabela {
  return {
    cabecalho: ["Mês", "Receitas", "Despesas", "Saldo", "Situação"],
    linhas: meses.map((m) => [
      nomeDoMes(m.mes),
      reais(m.receitasCentavos),
      reais(m.despesasCentavos),
      reais(m.saldoCentavos),
      m.saldoCentavos < 0 ? "saldo negativo" : "Sem alerta",
    ]),
  };
}

/** Baixa o arquivo pelo navegador; nada é gravado no aparelho além do download. */
export function baixarCsv(nome: string, { cabecalho, linhas }: Tabela): void {
  const url = URL.createObjectURL(
    new Blob([montarCsv(cabecalho, linhas)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  // Revogar na hora cancela o download em alguns navegadores (Safari, Firefox).
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
