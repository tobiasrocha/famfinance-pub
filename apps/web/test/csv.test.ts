/** FFN-T08-CA-08 — o CSV tem os mesmos dados da tabela e é seguro no Excel (FFN-B-046). */
import { describe, expect, it } from "vitest";

import { montarCsv, nomeDoCsv, reaisNoCsv, tabelaCategorias } from "../src/rotas/relatorios/csv";

describe("FFN-T08-CA-08: montarCsv", () => {
  it("usa BOM, ponto e vírgula e quebra de linha CRLF", () => {
    const csv = montarCsv(["Categoria", "Gasto"], [["Mercado", "1200,00"]]);
    expect(csv).toBe("\uFEFFCategoria;Gasto\r\nMercado;1200,00\r\n");
  });

  it("neutraliza texto que começa com =, +, - ou @ com uma aspa simples na frente", () => {
    const csv = montarCsv(["Nome"], [["=SOMA(A1)"], ["+1"], ["-2"], ["@cmd"], ["Normal"]]);
    expect(csv).toBe("\uFEFFNome\r\n'=SOMA(A1)\r\n'+1\r\n'-2\r\n'@cmd\r\nNormal\r\n");
  });

  it("neutraliza também depois de espaço ou tabulação à frente", () => {
    expect(montarCsv(["N"], [[" =1"], ["\t=1"]])).toBe("\uFEFFN\r\n' =1\r\n'\t=1\r\n");
  });

  it("cerca de aspas o texto com ponto e vírgula, aspas ou quebra de linha", () => {
    const csv = montarCsv(["N"], [["a;b"], ['diz "oi"'], ["l1\nl2"]]);
    expect(csv).toBe('\uFEFFN\r\n"a;b"\r\n"diz ""oi"""\r\n"l1\nl2"\r\n');
  });

  it("não neutraliza números: o negativo continua número", () => {
    expect(montarCsv(["Saldo"], [[{ numero: "-400,00" }]])).toBe("\uFEFFSaldo\r\n-400,00\r\n");
  });
});

describe("FFN-T08-CA-08: valores e nome do arquivo", () => {
  it("reais com vírgula, sem R$ e sem separador de milhar", () => {
    expect(reaisNoCsv(120_000)).toBe("1200,00");
    expect(reaisNoCsv(-40_005)).toBe("-400,05");
    expect(reaisNoCsv(5)).toBe("0,05");
    expect(reaisNoCsv(123_456_789)).toBe("1234567,89");
  });

  it("nome relatorio-<tipo>-<mes>.csv", () => {
    expect(nomeDoCsv("categoria", "2026-12")).toBe("relatorio-categoria-2026-12.csv");
  });
});

describe("FFN-T08-CA-08: tabela da categoria", () => {
  it("traz as colunas da tabela, com a situação em texto", () => {
    const { cabecalho, linhas } = tabelaCategorias([
      {
        categoriaId: "a",
        nome: "=Mercado",
        arquivada: false,
        limiteCentavos: 100_000,
        gastoCentavos: 101_000,
        percentual: 101,
      },
      {
        categoriaId: "b",
        nome: "Lazer",
        arquivada: true,
        limiteCentavos: null,
        gastoCentavos: 5_000,
        percentual: null,
      },
    ]);
    expect(cabecalho).toEqual(["Categoria", "Gasto", "Limite", "%", "Situação"]);
    expect(linhas).toEqual([
      ["=Mercado", { numero: "1010,00" }, { numero: "1000,00" }, { numero: "101" }, "estourou"],
      ["Lazer (arquivada)", { numero: "50,00" }, "", "", "sem limite"],
    ]);
  });
});
