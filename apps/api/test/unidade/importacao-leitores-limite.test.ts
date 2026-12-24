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

function ofxComFitid(fitid: string): string {
  return `<OFX>\n<STMTTRN>\n<DTPOSTED>20260302000000\n<TRNAMT>-1.00\n<FITID>${fitid}\n<MEMO>X\n</STMTTRN>\n</OFX>\n`;
}

describe("FFN-T04-CA-33 — FITID mascarado e limitado", () => {
  it.each([["ofx"], ["ofc"]] as const)(
    "FFN-T04-CA-33: %s com CPF no FITID sai sem o CPF",
    (formato) => {
      for (const fitid of ["529.982.247-25", "529 982 247 25", "ID529.982.247-25"]) {
        const r = lerExtrato(formato, bytes(ofxComFitid(fitid)));
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const id = r.extrato.transacoes[0]?.idBanco ?? "";
        expect(id).not.toMatch(/247|982|529/);
      }
    },
  );

  it("FFN-T04-CA-33: FITID comum continua igual", () => {
    const r = lerExtrato("ofx", bytes(ofxComFitid("2345")));
    expect(r.ok && r.extrato.transacoes[0]?.idBanco).toBe("2345");
  });

  it("FFN-T04-CA-33: 255 caracteres passa e 256 recusa com a linha e a mensagem fixa", () => {
    expect(lerExtrato("ofx", bytes(ofxComFitid("A".repeat(255)))).ok).toBe(true);
    expect(lerExtrato("ofx", bytes(ofxComFitid("A".repeat(256))))).toEqual({
      ok: false,
      erros: [{ linha: 2, motivo: "Identificador longo demais." }],
    });
  });

  it("FFN-T04-CA-33: CSV não muda, idBanco continua nulo", () => {
    const r = lerExtrato("csv", bytes(csv("X")));
    expect(r.ok && r.extrato.transacoes[0]?.idBanco).toBeNull();
  });
});

describe("FFN-T04-CA-35 — FITID não regride com o CPF em grupos", () => {
  it.each(["529 982 PIX 247 25", "529 982 247,25", "529 98x2 47 25", "529 982 247 25"])(
    "FFN-T04-CA-35: FITID %s sai nulo ou com no máximo 4 dígitos",
    (fitid) => {
      const r = lerExtrato("ofx", bytes(ofxComFitid(fitid)));
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const id = r.extrato.transacoes[0]?.idBanco ?? "";
      expect(id.replace(/\D/g, "").length).toBeLessThanOrEqual(4);
    },
  );

  it("FFN-T04-CA-35: FITID comum continua igual", () => {
    for (const fitid of ["2345", "ABC123"]) {
      const r = lerExtrato("ofx", bytes(ofxComFitid(fitid)));
      expect(r.ok && r.extrato.transacoes[0]?.idBanco).toBe(fitid);
    }
  });
});

describe("FFN-T04-CA-34 — arquivo hostil de 10 MiB", () => {
  const TAMANHO = 10 * 1024 * 1024;

  it("FFN-T04-CA-34: OFX de tags abertas distintas é lido em menos de 2 segundos (sanidade de tempo)", () => {
    const texto = "<OFX><STMTTRN>";
    const partes: string[] = [texto];
    let total = texto.length;
    for (let n = 0; total < TAMANHO; n += 1) {
      const parte = `<T${n}>v`;
      partes.push(parte);
      total += parte.length;
    }
    const inicio = performance.now();
    const r = lerExtrato("ofx", bytes(partes.join("")));
    expect(performance.now() - inicio).toBeLessThan(2000);
    expect(r.ok).toBe(false);
  });

  it.each([
    ["só de quebras de linha", "\n".repeat(TAMANHO)],
    ["cabeçalho válido e quebras de linha", `data;historico;valor\n${"\n".repeat(TAMANHO)}`],
  ])("FFN-T04-CA-34: CSV %s é lido em menos de 2 segundos", (_nome, texto) => {
    const inicio = performance.now();
    const r = lerExtrato("csv", bytes(texto));
    expect(performance.now() - inicio).toBeLessThan(2000);
    expect(r.ok).toBe(false);
  });

  it("FFN-T04-CA-34: erro de linha mantém o número com linhas vazias antes", () => {
    const r = lerExtrato("csv", bytes("\n\ndata;historico;valor\n\n20260102;OK;abc\n"));
    expect(r).toEqual({ ok: false, erros: [{ linha: 5, motivo: "Valor ou sentido inválido." }] });
  });
});
