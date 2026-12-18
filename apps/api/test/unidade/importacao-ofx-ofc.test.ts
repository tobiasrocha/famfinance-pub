/** FFN-T04-CA-06 (parte) e CA-08 — leitor OFX e OFC. */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { lerOfxOfc } from "../../src/importacao/domain/ler-ofx-ofc";
import { ERRO_LAYOUT } from "../../src/importacao/domain/transacao-extrato";

const abrir = (nome: string) =>
  readFileSync(new URL(`../fixtures/extratos/${nome}`, import.meta.url), "utf8");

function extrairOk(texto: string) {
  const r = lerOfxOfc(texto);
  if (!r.ok) throw new Error("esperava leitura ok");
  return r.extrato;
}

const ESPERADAS = [
  { data: "2026-03-02", valorCentavos: -15075, descricao: "COMPRA DEBITO", documento: "000111" },
  { data: "2026-03-03", valorCentavos: 200000, descricao: "CREDITO SALARIO", documento: "000222" },
  { data: "2026-03-03", valorCentavos: -2000, descricao: "TARIFA", documento: "000111" },
  { data: "2026-03-04", valorCentavos: -8010, descricao: "PIX ENVIADO", documento: "000333" },
];

describe("FFN-T04-CA-06 — OFX e OFC", () => {
  it.each(["caixa-ficticio.ofx", "caixa-ficticio.ofc"])(
    "FFN-T04-CA-06: lê %s com data, valor, documento e histórico",
    (nome) => {
      const extrato = extrairOk(abrir(nome));
      expect(extrato.finalConta).toBe("2345");
      expect(extrato.transacoes.map(({ idBanco: _, ...resto }) => resto)).toEqual(ESPERADAS);
    },
  );

  it("FFN-T04-CA-08: mesmo documento com data ou valor diferente são duas transações", () => {
    const extrato = extrairOk(abrir("caixa-ficticio.ofx"));
    const comDoc111 = extrato.transacoes.filter((t) => t.documento === "000111");
    expect(comDoc111).toHaveLength(2);
  });

  it("FFN-T04-CA-06: aceita tags fechadas, valor com ponto decimal e sem sufixo de fuso", () => {
    const texto =
      "<OFX><STMTTRN><DTPOSTED>20260105</DTPOSTED><TRNAMT>-0.07</TRNAMT><MEMO>X</MEMO></STMTTRN></OFX>";
    const [t] = extrairOk(texto).transacoes;
    expect(t).toMatchObject({ data: "2026-01-05", valorCentavos: -7, documento: null });
  });

  it("FFN-T04-CA-06: valor decimal não sofre erro de ponto flutuante", () => {
    const texto =
      "<OFX><STMTTRN><DTPOSTED>20260105<TRNAMT>1.15<MEMO>X</STMTTRN><STMTTRN><DTPOSTED>20260105<TRNAMT>-19.99<MEMO>Y</STMTTRN></OFX>";
    expect(extrairOk(texto).transacoes.map((t) => t.valorCentavos)).toEqual([115, -1999]);
  });

  it("FFN-T04-CA-09: sem lançamentos recusa com a mensagem de layout", () => {
    expect(lerOfxOfc("<OFX></OFX>")).toEqual({
      ok: false,
      erros: [{ linha: 0, motivo: ERRO_LAYOUT }],
    });
  });

  it("FFN-T04-CA-06: lançamento com data ou valor inválido recusa o arquivo inteiro sem ecoar o conteúdo", () => {
    const texto =
      "<OFX><STMTTRN><DTPOSTED>20260105<TRNAMT>-1.00<MEMO>OK</STMTTRN>" +
      "<STMTTRN><DTPOSTED>20261305<TRNAMT>abc-SEGREDO<MEMO>Y</STMTTRN></OFX>";
    const r = lerOfxOfc(texto);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros.length).toBeGreaterThan(0);
    expect(JSON.stringify(r.erros)).not.toContain("SEGREDO");
    expect(JSON.stringify(r.erros)).not.toContain("20261305");
  });

  it("FFN-T04-CA-06: lixo binário é recusado", () => {
    const lixo = String.fromCharCode(...Array.from({ length: 5000 }, (_, i) => (i * 7) % 256));
    expect(lerOfxOfc(lixo).ok).toBe(false);
  });

  it("FFN-T04-CA-06: 20 mil lançamentos são lidos em tempo razoável", () => {
    const um = "<STMTTRN><DTPOSTED>20260105<TRNAMT>-1.00<CHECKNUM>1<MEMO>COMPRA</STMTTRN>";
    const inicio = performance.now();
    const extrato = extrairOk(`<OFX>${um.repeat(20000)}</OFX>`);
    expect(extrato.transacoes).toHaveLength(20000);
    expect(performance.now() - inicio).toBeLessThan(10000);
  });

  it("FFN-T04-CA-06: tags abertas sem fim não travam", () => {
    const inicio = performance.now();
    lerOfxOfc("<".repeat(200000));
    expect(performance.now() - inicio).toBeLessThan(10000);
  });
});

describe("FFN-T04-CA-03 e revisão — OFX e OFC", () => {
  const um = (extra: string) =>
    `<OFX><STMTTRN><DTPOSTED>20260105<TRNAMT>-1.00${extra}</STMTTRN></OFX>`;

  it("FFN-T04-CA-03: CPF no CHECKNUM é descartado e conta no FITID fica com 4 dígitos", () => {
    const [t] = extrairOk(um("<CHECKNUM>12345678909<FITID>0000000012345<MEMO>X")).transacoes;
    expect(t?.documento).toBeNull();
    expect(t?.idBanco).toBe("2345");
  });

  it("FFN-T04-CA-06: MEMO vazio cai para NAME", () => {
    const [t] = extrairOk(um("<MEMO><NAME>LOJA")).transacoes;
    expect(t?.descricao).toBe("LOJA");
  });

  it("FFN-T04-CA-06: aceita CRLF", () => {
    const texto = abrir("caixa-ficticio.ofx").replace(/\n/g, "\r\n");
    expect(extrairOk(texto).transacoes).toHaveLength(4);
  });

  it("FFN-T04-CA-06: mais de 50 mil lançamentos é recusado", () => {
    const l = "<STMTTRN><DTPOSTED>20260105<TRNAMT>-1.00</STMTTRN>";
    expect(lerOfxOfc(`<OFX>${l.repeat(50001)}</OFX>`).ok).toBe(false);
  });
});
