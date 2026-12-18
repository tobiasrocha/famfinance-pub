/** FFN-T04-CA-07 e CA-09 — leitor CSV e TXT. */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { lerCsv } from "../../src/importacao/domain/ler-csv";
import { ERRO_LAYOUT } from "../../src/importacao/domain/transacao-extrato";

const abrir = (nome: string) =>
  readFileSync(new URL(`../fixtures/extratos/${nome}`, import.meta.url), "utf8");

function extrairOk(texto: string) {
  const r = lerCsv(texto);
  if (!r.ok) throw new Error("esperava leitura ok");
  return r.extrato;
}

describe("FFN-T04-CA-07 — TXT da Caixa", () => {
  it("FFN-T04-CA-07: ignora as linhas SALDO DIA sem erro", () => {
    const extrato = extrairOk(abrir("caixa-ficticio.txt"));
    expect(extrato.transacoes).toHaveLength(4);
    expect(extrato.transacoes.some((t) => t.descricao.includes("SALDO"))).toBe(false);
  });

  it("FFN-T04-CA-07: C e D definem o sentido, conta com 4 dígitos e CPF descartado", () => {
    const extrato = extrairOk(abrir("caixa-ficticio.txt"));
    expect(extrato.finalConta).toBe("2345");
    expect(extrato.transacoes.map((t) => [t.data, t.valorCentavos, t.documento])).toEqual([
      ["2026-03-02", -15075, "000111"],
      ["2026-03-03", 200000, "000222"],
      ["2026-03-03", -2000, "000111"],
      ["2026-03-04", -8010, "000333"],
    ]);
    expect(extrato.transacoes[3]?.descricao).toBe("PIX ENVIADO");
  });
});

describe("FFN-T04-CA-09 — CSV", () => {
  it("FFN-T04-CA-09: reconhece colunas por apelido com separador ponto e vírgula", () => {
    const extrato = extrairOk(abrir("generico-ficticio-ponto-e-virgula.csv"));
    expect(extrato.finalConta).toBeNull();
    expect(extrato.transacoes).toEqual([
      {
        data: "2026-03-02",
        valorCentavos: -15075,
        descricao: "COMPRA DEBITO",
        documento: "000111",
        idBanco: null,
      },
      {
        data: "2026-03-03",
        valorCentavos: 200000,
        descricao: "CREDITO SALARIO",
        documento: "000222",
        idBanco: null,
      },
    ]);
  });

  it("FFN-T04-CA-09: reconhece colunas com separador vírgula e data ISO", () => {
    const extrato = extrairOk(abrir("generico-ficticio-virgula.csv"));
    expect(extrato.transacoes.map((t) => [t.data, t.valorCentavos, t.documento])).toEqual([
      ["2026-03-02", -15075, null],
      ["2026-03-03", 200000, null],
    ]);
  });

  it("FFN-T04-CA-09: aceita campos entre aspas com o separador dentro", () => {
    const e = extrairOk('data;historico;valor\n20260102;"LOJA; FILIAL ""1""";-10,50\n');
    expect(e.transacoes[0]).toMatchObject({ descricao: 'LOJA; FILIAL "1"', valorCentavos: -1050 });
  });

  it("FFN-T04-CA-09: cabeçalho desconhecido recusa o arquivo inteiro", () => {
    expect(lerCsv("foo;bar;baz\n1;2;3\n")).toEqual({
      ok: false,
      erros: [{ linha: 1, motivo: ERRO_LAYOUT }],
    });
  });

  it("FFN-T04-CA-09: qualquer linha inválida recusa tudo, sem ecoar o conteúdo", () => {
    const r = lerCsv("data;historico;valor\n20260102;OK;-1,00\n20269999;SEGREDO;xx\n");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros[0]?.linha).toBe(3);
    expect(JSON.stringify(r.erros)).not.toContain("SEGREDO");
  });

  it("FFN-T04-CA-09: arquivo vazio e lixo binário são recusados", () => {
    expect(lerCsv("").ok).toBe(false);
    const lixo = String.fromCharCode(...Array.from({ length: 5000 }, (_, i) => (i * 13) % 256));
    expect(lerCsv(lixo).ok).toBe(false);
  });

  it("FFN-T04-CA-09: cabeçalho sem lançamentos, ou só com SALDO DIA, é recusado", () => {
    for (const texto of ["data;historico;valor\n", "data;historico;valor\n20260101;SALDO DIA;10,00\n"]) {
      const r = lerCsv(texto);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erros[0]?.motivo).toBe(ERRO_LAYOUT);
    }
  });

  it("FFN-T04-CA-09: 20 mil lançamentos são lidos em tempo razoável", () => {
    const linhas = Array.from({ length: 20000 }, () => "20260102;COMPRA;-1,00");
    const inicio = performance.now();
    const extrato = extrairOk(`data;historico;valor\n${linhas.join("\n")}\n`);
    expect(extrato.transacoes).toHaveLength(20000);
    expect(performance.now() - inicio).toBeLessThan(10000);
  });
});

describe("FFN-T04-CA-09 e revisão — sentido, documento e tetos", () => {
  const txt = (linha: string) => lerCsv(`Data_Mov;Nr_Doc;Historico;Valor;Deb_Cred\n${linha}\n`);

  it.each(['"20260102";"1";"X";"1.00";""', '"20260102";"1";"X";"1.00";"Z"'])(
    "FFN-T04-CA-09: sentido vazio ou diferente de C e D é erro de linha: %s",
    (linha) => {
      const r = txt(linha);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erros[0]?.linha).toBe(2);
    },
  );

  it.each(['"20260102";"1";"X";"-1.00";"C"', '"20260102";"1";"X";"-1.00";"D"'])(
    "FFN-T04-CA-09: C ou D com valor já negativo é erro: %s",
    (linha) => expect(txt(linha).ok).toBe(false),
  );

  it("FFN-T04-CA-03: CPF no Nr_Doc é descartado", () => {
    const r = txt('"20260102";"12345678909";"X";"1.00";"D"');
    expect(r.ok && r.extrato.transacoes[0]?.documento).toBeNull();
  });

  it("FFN-T04-CA-09: aceita CRLF e recusa aspas mal fechadas sem travar", () => {
    expect(lerCsv("data;historico;valor\r\n20260102;X;-1,00\r\n").ok).toBe(true);
    expect(lerCsv('data;historico;valor\n20260102;"X;-1,00\n').ok).toBe(false);
  });

  it("FFN-T04-CA-09: mais de 50 mil lançamentos é recusado", () => {
    const linhas = Array.from({ length: 50001 }, () => "20260102;C;-1,00");
    expect(lerCsv(`data;historico;valor\n${linhas.join("\n")}`).ok).toBe(false);
  });
});
