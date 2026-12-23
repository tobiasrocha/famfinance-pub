/** FFN-T04-CA-26 — descrição acima do limite é recusada antes de limpar (FFN-B-071). */
import { describe, expect, it } from "vitest";

import { lerExtrato } from "../../src/importacao/domain/ler-extrato";
import type { Formato } from "../../src/importacao/domain/transacao-extrato";

const MENSAGEM = "Descrição longa demais.";
const LAYOUT = "Não reconhecemos o layout. Confira o banco escolhido.";
const bytes = (texto: string) => new TextEncoder().encode(texto);

function csv(descricao: string): string {
  return `data;historico;valor\n20260102;${descricao};-1,00\n`;
}

function ofx(descricao: string): string {
  return `<OFX>\n<STMTTRN>\n<DTPOSTED>20260302000000\n<TRNAMT>-1.00\n<MEMO>${descricao}\n</STMTTRN>\n</OFX>\n`;
}

const LEITORES: [Formato, (d: string) => string][] = [
  ["csv", csv],
  ["txt", csv],
  ["ofx", ofx],
  ["ofc", ofx],
];

describe("FFN-T04-CA-26 — limite da descrição por leitor", () => {
  it.each(LEITORES)(
    "FFN-T04-CA-26: %s com 2.001 caracteres é recusado com a linha",
    (formato, montar) => {
      const r = lerExtrato(formato, bytes(montar("A".repeat(2001))));
      expect(r).toEqual({ ok: false, erros: [{ linha: 2, motivo: MENSAGEM }] });
    },
  );

  it.each(LEITORES)("FFN-T04-CA-26: %s com 2.000 caracteres passa", (formato, montar) => {
    const r = lerExtrato(formato, bytes(montar("A".repeat(2000))));
    expect(r.ok).toBe(true);
  });

  it("FFN-T04-CA-26: linha de CSV com 8 KiB + 1 é recusada, com 8 KiB passa", () => {
    const linha = (n: number) => {
      const inicio = "20260102;OK;-1,00;";
      return inicio + "9".repeat(n - inicio.length);
    };
    const ler = (n: number) =>
      lerExtrato("csv", bytes(`data;historico;valor;nr_doc\n${linha(n)}\n`));
    expect(ler(8 * 1024 + 1)).toEqual({ ok: false, erros: [{ linha: 2, motivo: MENSAGEM }] });
    expect(ler(8 * 1024).ok).toBe(true);
  });

  it("FFN-T04-CA-26: cabeçalho gigante é recusado como layout, não como descrição", () => {
    const r = lerExtrato(
      "csv",
      bytes(`data;historico;valor;${"x".repeat(9000)}\n20260102;OK;-1,00;\n`),
    );
    expect(r).toEqual({ ok: false, erros: [{ linha: 1, motivo: LAYOUT }] });
  });

  it.each([
    ["csv", (lixo: string) => `data;historico;valor\n20260102;${lixo};-1,00\n`],
    ["ofx", (lixo: string) => ofx(lixo)],
  ] as const)(
    "FFN-T04-CA-26: %s de 10 MiB em uma só linha é lido em menos de 1 segundo",
    (formato, montar) => {
      const tamanho = 10 * 1024 * 1024;
      const dados = bytes(montar("A1 ".repeat(tamanho / 3 - 100)));
      expect(dados.length).toBeLessThanOrEqual(tamanho);
      const inicio = performance.now();
      const r = lerExtrato(formato, dados);
      const ms = performance.now() - inicio;
      expect(ms).toBeLessThan(1000);
      expect(r.ok).toBe(false);
    },
  );
});
