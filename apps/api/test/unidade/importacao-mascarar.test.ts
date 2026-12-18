/** FFN-T04-CA-03 (parte de leitura) — conta com 4 dígitos e CPF descartado. */
import { describe, expect, it } from "vitest";

import {
  finalDaConta,
  limparDescricao,
  mascararIdentificador,
} from "../../src/importacao/domain/mascarar";

describe("FFN-T04-CA-03 — finalDaConta", () => {
  it("FFN-T04-CA-03: guarda só os 4 últimos dígitos", () => {
    expect(finalDaConta("0000000012345")).toBe("2345");
    expect(finalDaConta("0000000000000000012345")).toBe("2345");
  });

  it("FFN-T04-CA-03: ignora pontuação e devolve null sem 4 dígitos", () => {
    expect(finalDaConta("1234-5")).toBe("2345");
    expect(finalDaConta("12")).toBeNull();
    expect(finalDaConta("")).toBeNull();
  });
});

describe("FFN-T04-CA-03 — limparDescricao", () => {
  it("FFN-T04-CA-03: remove CPF com e sem pontuação", () => {
    expect(limparDescricao("PIX ENVIADO 123.456.789-09")).toBe("PIX ENVIADO");
    expect(limparDescricao("PIX 12345678909 FULANO")).toBe("PIX FULANO");
  });

  it("FFN-T04-CA-03: remove CNPJ com e sem pontuação", () => {
    expect(limparDescricao("PAGTO 12.345.678/0001-95 LOJA")).toBe("PAGTO LOJA");
    expect(limparDescricao("PAGTO 12345678000195")).toBe("PAGTO");
  });

  it("FFN-T04-CA-03: números longos ficam só com os 4 últimos", () => {
    expect(limparDescricao("TED CONTA 0000000012345 X")).toBe("TED CONTA 2345 X");
  });

  it("FFN-T04-CA-03: cartão e CPF com dígitos separados por espaço ou pontuação", () => {
    expect(limparDescricao("COMPRA 1234 5678 9012 3456 LOJA")).toBe("COMPRA 3456 LOJA");
    expect(limparDescricao("PIX 123 456 789 09 FULANO")).toBe("PIX FULANO");
    expect(limparDescricao("PIX 123.456.789 - 09 FULANO")).toBe("PIX FULANO");
  });

  it("FFN-T04-CA-03: não apaga documento de 6 dígitos, data nem valores", () => {
    expect(limparDescricao("DOC 000111 EM 20/03/2026 150 000111")).toBe(
      "DOC 000111 EM 20/03/2026 150 000111",
    );
    expect(limparDescricao("COMPRA R$ 1.234,56 EM 10 20 30")).toBe(
      "COMPRA R$ 1.234,56 EM 10 20 30",
    );
  });

  it("FFN-T04-CA-03: mantém o texto comum e números curtos", () => {
    expect(limparDescricao("COMPRA DEBITO 12345678")).toBe("COMPRA DEBITO 12345678");
  });
});

describe("FFN-T04-CA-03 — mascararIdentificador (documento e id do banco)", () => {
  it("FFN-T04-CA-03: 11 ou 14 dígitos viram null; 9 ou mais ficam com 4; curto fica", () => {
    expect(mascararIdentificador("12345678909")).toBeNull();
    expect(mascararIdentificador("12.345.678/0001-95")).toBeNull();
    expect(mascararIdentificador("0000000012345")).toBe("2345");
    expect(mascararIdentificador("000111")).toBe("000111");
  });
});

describe("FFN-T04-CA-03 — falsos positivos aceitos (erra para o lado seguro)", () => {
  it("FFN-T04-CA-03: número de 9 dígitos ou mais no histórico fica só com os 4 últimos, mesmo sendo valor ou documento", () => {
    expect(limparDescricao("PAGTO R$ 123.456.789,00")).not.toContain("123");
    expect(limparDescricao("DOC 123 456 789")).not.toContain("123");
  });
});
