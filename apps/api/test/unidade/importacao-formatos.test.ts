/** FFN-T04-CA-06 e CA-08 — entrada única, decodificação e chave de duplicidade. */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { chavesDoExtrato, ERRO_LAYOUT, lerExtrato } from "../../src/importacao/index";
import type { ExtratoLido, Formato } from "../../src/importacao/index";

const bytes = (nome: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/extratos/${nome}`, import.meta.url)));

function ler(formato: Formato, nome: string): ExtratoLido {
  const r = lerExtrato(formato, bytes(nome));
  if (!r.ok) throw new Error("esperava leitura ok");
  return r.extrato;
}

describe("FFN-T04-CA-06 — três formatos, mesmo resultado", () => {
  it("FFN-T04-CA-06: OFX, OFC e TXT dão as mesmas transações e as mesmas chaves", async () => {
    const [ofx, ofc, txt] = [
      ler("ofx", "caixa-ficticio.ofx"),
      ler("ofc", "caixa-ficticio.ofc"),
      ler("txt", "caixa-ficticio.txt"),
    ];
    const campos = (e: ExtratoLido) =>
      e.transacoes.map((t) => [t.data, t.valorCentavos, t.documento, t.descricao]);
    expect(campos(ofc)).toEqual(campos(ofx));
    expect(campos(txt)).toEqual(campos(ofx));
    const chaves = await Promise.all(
      [ofx, ofc, txt].map((e) => chavesDoExtrato("conta-1", e.transacoes)),
    );
    expect(chaves[1]).toEqual(chaves[0]);
    expect(chaves[2]).toEqual(chaves[0]);
  });
});

describe("FFN-T04-CA-08 — chave de duplicidade", () => {
  const base = {
    data: "2026-03-02",
    valorCentavos: -100,
    descricao: "COMPRA",
    documento: "1",
    idBanco: null,
  };

  it("FFN-T04-CA-08: mesmo documento com valor ou data diferente gera chaves diferentes", async () => {
    const chaves = await chavesDoExtrato("c", [
      base,
      { ...base, valorCentavos: -200 },
      { ...base, data: "2026-03-03" },
    ]);
    expect(new Set(chaves).size).toBe(3);
  });

  it("FFN-T04-CA-08: duas compras idênticas no mesmo arquivo não viram uma", async () => {
    const chaves = await chavesDoExtrato("c", [base, base]);
    expect(new Set(chaves).size).toBe(2);
  });

  it("FFN-T04-CA-08: campos com NUL não colidem", async () => {
    const a = await chavesDoExtrato("c", [{ ...base, documento: "a\u0000b", descricao: "c" }]);
    const b = await chavesDoExtrato("c", [{ ...base, documento: "a", descricao: "b\u0000c" }]);
    expect(a).not.toEqual(b);
  });

  it("FFN-T04-CA-08: calcula muitas chaves em lotes", async () => {
    const todas = Array.from({ length: 1200 }, (_, i) => ({ ...base, valorCentavos: i }));
    expect(new Set(await chavesDoExtrato("c", todas)).size).toBe(1200);
  });

  it("FFN-T04-CA-08: as chaves dependem da conta e são estáveis", async () => {
    const a = await chavesDoExtrato("c1", [base]);
    expect(await chavesDoExtrato("c1", [base])).toEqual(a);
    expect(await chavesDoExtrato("c2", [base])).not.toEqual(a);
    expect(a[0]).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("FFN-T04-CA-06 — tetos", () => {
  it("FFN-T04-CA-06: arquivo acima de 10 MiB é recusado sem ler o conteúdo", () => {
    const r = lerExtrato("csv", new Uint8Array(10 * 1024 * 1024 + 1));
    expect(r).toEqual({ ok: false, erros: [{ linha: 0, motivo: "Arquivo maior que 10 MB." }] });
  });
});

describe("FFN-T04-CA-06 — decodificação", () => {
  it("FFN-T04-CA-06: cai para Windows-1252 quando o UTF-8 é inválido", () => {
    const texto = "data;historico;valor\n20260102;PIX AÇÃO;-1,00\n";
    const latin1 = Uint8Array.from(texto, (c) => c.charCodeAt(0));
    const r = lerExtrato("csv", latin1);
    expect(r.ok && r.extrato.transacoes[0]?.descricao).toBe("PIX AÇÃO");
  });

  it("FFN-T04-CA-06: UTF-8 com BOM é lido", () => {
    const corpo = new TextEncoder().encode("data;historico;valor\n20260102;PIX;-1,00\n");
    const r = lerExtrato("csv", Uint8Array.from([0xef, 0xbb, 0xbf, ...corpo]));
    expect(r.ok).toBe(true);
  });

  it("FFN-T04-CA-09: formato errado para o conteúdo recusa com a mensagem de layout", () => {
    const r = lerExtrato("txt", bytes("caixa-ficticio.ofx"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erros[0]?.motivo).toBe(ERRO_LAYOUT);
  });
});
