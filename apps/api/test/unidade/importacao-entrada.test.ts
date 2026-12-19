/** FFN-T04-CA-12 e CA-13 (parte de banco e formato) — regras de entrada do envio. */
import { describe, expect, it } from "vitest";

import { bancoEFormatoValidos, conferirTipo } from "../../src/importacao/domain/entrada";

const bytes = (texto: string) => new TextEncoder().encode(texto);

describe("FFN-T04-CA-13 — banco e formato", () => {
  it("FFN-T04-CA-13: caixa aceita ofx, ofc e txt; generico aceita csv", () => {
    expect(bancoEFormatoValidos("caixa", "ofx")).toBe(true);
    expect(bancoEFormatoValidos("caixa", "ofc")).toBe(true);
    expect(bancoEFormatoValidos("caixa", "txt")).toBe(true);
    expect(bancoEFormatoValidos("generico", "csv")).toBe(true);
  });

  it("FFN-T04-CA-13: outro banco, formato cruzado, pdf e lixo são recusados", () => {
    expect(bancoEFormatoValidos("nubank", "ofx")).toBe(false);
    expect(bancoEFormatoValidos("caixa", "csv")).toBe(false);
    expect(bancoEFormatoValidos("generico", "ofx")).toBe(false);
    expect(bancoEFormatoValidos("caixa", "pdf")).toBe(false);
    expect(bancoEFormatoValidos("__proto__", "ofx")).toBe(false);
    expect(bancoEFormatoValidos("constructor", "csv")).toBe(false);
  });
});

describe("FFN-T04-CA-12 — conferir o tipo pelo conteúdo", () => {
  it("FFN-T04-CA-12: OFX e OFC precisam da tag de abertura nos primeiros 8 KiB", () => {
    expect(conferirTipo("ofx", bytes("OFXHEADER:100\n<OFX>\n<STMTTRN>"))).toBe(true);
    expect(conferirTipo("ofx", bytes("<ofx><bankmsgsrsv1>"))).toBe(true);
    expect(conferirTipo("ofc", bytes("<OFC>\n<ACCTSTMT>"))).toBe(true);
    expect(conferirTipo("ofx", bytes("Conta;Data;Valor"))).toBe(false);
    expect(conferirTipo("ofc", bytes("x".repeat(9000) + "<OFC>"))).toBe(false);
  });

  it("FFN-T04-CA-12: TXT e CSV não podem ter byte NUL nem ser vazios", () => {
    expect(conferirTipo("txt", bytes('"Conta";"Data_Mov"\n'))).toBe(true);
    expect(conferirTipo("csv", bytes("data;historico;valor\n"))).toBe(true);
    expect(conferirTipo("csv", new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0x01]))).toBe(false);
    expect(conferirTipo("txt", new Uint8Array(0))).toBe(false);
  });

  it("FFN-T04-CA-12: PDF e imagem não passam como texto", () => {
    expect(conferirTipo("csv", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(false);
    expect(conferirTipo("ofx", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe(false);
  });
});
