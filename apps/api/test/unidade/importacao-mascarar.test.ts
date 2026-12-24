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

describe("FFN-T04-CA-03 — M1 do G3 do B-061 e limpeza da descrição (FFN-B-062)", () => {
  it("FFN-T04-CA-03: CPF em formato misto some", () => {
    expect(limparDescricao("PIX CPF 123 456 789-01 FULANO")).toBe("PIX CPF FULANO");
    expect(limparDescricao("PIX 123 456 78901 FULANO")).toBe("PIX FULANO");
    expect(limparDescricao("PIX 123.456.789 01 FULANO")).toBe("PIX FULANO");
    expect(limparDescricao("PAGTO 12 345 678 0001 95 LOJA")).toBe("PAGTO LOJA");
  });

  it("FFN-T04-CA-03: dígitos de largura total e caracteres invisíveis não escapam", () => {
    expect(limparDescricao("PIX １２３４５６７８９０９ FULANO")).toBe("PIX FULANO");
    expect(limparDescricao("PIX 123\u200B456\u200B789-09 FULANO")).toBe("PIX FULANO");
    expect(limparDescricao("PIX 123 456\u200B 78901 FULANO")).toBe("PIX FULANO");
  });

  it("FFN-T04-CA-03: remove controle de direção e NUL e corta em 200 caracteres", () => {
    expect(limparDescricao("COMPRA\u202E LOJA\u0000 X")).toBe("COMPRA LOJA X");
    expect(limparDescricao("A".repeat(300))).toHaveLength(200);
    expect(Array.from(limparDescricao("😀".repeat(300)))).toHaveLength(200);
  });
});

describe("FFN-T04-CA-03 — CPF com número vizinho (review do B-062)", () => {
  it("FFN-T04-CA-03: CPF em grupos some mesmo com número colado antes ou depois", () => {
    expect(limparDescricao("PIX 55 123 456 789-01 FULANO")).toBe("PIX 55 FULANO");
    expect(limparDescricao("PIX 123 456 78901 99 FULANO")).toBe("PIX 99 FULANO");
    expect(limparDescricao("PIX 123 456 789 - 01 FULANO")).toBe("PIX FULANO");
    expect(limparDescricao("PIX 123 . 456 . 789 - 01 FULANO")).toBe("PIX FULANO");
  });

  it("FFN-T04-CA-03: sequência hostil de separadores é linear", () => {
    const inicio = performance.now();
    const saida = limparDescricao(`1 ${"- ".repeat(100_000)}2 ${". ".repeat(50_000)}3`);
    expect(saida.length).toBeLessThanOrEqual(200);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });
});

describe("FFN-T04-CA-18 — CPF em qualquer formato não é gravado (FFN-B-068)", () => {
  it.each([
    ["PIX CPF:123 456 789 01 FULANO", "PIX CPF FULANO"],
    ["PIX 123 456 789/01 FULANO", "PIX FULANO"],
    ["PIX 123_456_789_01 FULANO", "PIX FULANO"],
    ["PIX 123,456,789,01 FULANO", "PIX FULANO"],
    ["PIX ***.456.789-** FULANO", "PIX FULANO"],
    ["PIX CPF***.456.789-** FULANO", "PIX CPF FULANO"],
  ])("FFN-T04-CA-18: %s", (entrada, esperado) => {
    const saida = limparDescricao(entrada);
    expect(saida).toBe(esperado);
    expect(saida).not.toMatch(/456|789/);
  });

  it("FFN-T04-CA-18: valor, data, número curto e cartão com asteriscos ficam", () => {
    expect(limparDescricao("COMPRA R$ 1.234,56 LOJA")).toBe("COMPRA R$ 1.234,56 LOJA");
    expect(limparDescricao("PAGTO 2026-12-19")).toBe("PAGTO 2026-12-19");
    expect(limparDescricao("PIX 4 PARCELAS")).toBe("PIX 4 PARCELAS");
    expect(limparDescricao("ID 12345 LOJA")).toBe("ID 12345 LOJA");
    expect(limparDescricao("CARTAO ****1234 LOJA")).toBe("CARTAO ****1234 LOJA");
  });

  it("FFN-T04-CA-18: data seguida de valor com vírgula não é tomada por CPF", () => {
    expect(limparDescricao("PAGTO 2026-12-19 1.234,56")).toBe("PAGTO 2026-12-19 1.234,56");
  });
});

describe("FFN-T04-CA-22 — separadores incomuns e parciais com x ou bolinha (FFN-B-069)", () => {
  it.each([
    ["travessão", "PIX 123—456—789—01 FULANO"],
    ["meia-risca", "PIX 123.456.789–01 FULANO"],
    ["sinal de menos", "PIX 123.456.789−01 FULANO"],
    ["apóstrofo", "PIX 123'456'789'01 FULANO"],
    ["apóstrofo tipográfico", "PIX 123’456’789’01 FULANO"],
    ["mais", "PIX 123+456+789+01 FULANO"],
    ["barra vertical", "PIX 123|456|789|01 FULANO"],
    ["barra invertida", "PIX 123\\456\\789\\01 FULANO"],
    ["vírgula e ponto misturados", "PIX 123.456,789.01 FULANO"],
    ["vírgula e ponto trocados", "PIX 123,456.789-01 FULANO"],
    ["parcial com xxx", "PIX xxx.456.789-xx FULANO"],
    ["parcial com XXX", "PIX XXX.456.789-XX FULANO"],
    ["parcial com bolinhas", "PIX •••.456.789-•• FULANO"],
  ])("FFN-T04-CA-22: %s", (_caso, entrada) => {
    const saida = limparDescricao(entrada);
    expect(saida).toBe("PIX FULANO");
    expect(saida).not.toMatch(/456|789/);
  });

  it("FFN-T04-CA-22: valor, data, parcela e texto com x, ponto e vírgula seguem intactos", () => {
    expect(limparDescricao("PARC 01/12 R$ 99,90 LOJA")).toBe("PARC 01/12 R$ 99,90 LOJA");
    expect(limparDescricao("LOJA; FILIAL 2026-12-19")).toBe("LOJA; FILIAL 2026-12-19");
    expect(limparDescricao("COMPRA XXX LOJA 12")).toBe("COMPRA XXX LOJA 12");
    expect(limparDescricao("CARTAO ****1234 LOJA")).toBe("CARTAO ****1234 LOJA");
    expect(limparDescricao("PAGTO 2026-12-19 1.234,56")).toBe("PAGTO 2026-12-19 1.234,56");
  });
});

describe("FFN-T04-CA-22 — correções do /review da B-069 (ciclo 1)", () => {
  it.each([
    ["vírgula depois de cada grupo", "PIX 123, 456, 789, 01 FULANO", "PIX FULANO"],
    ["vírgula depois do CPF", "PIX CPF 123 456 789 01, FULANO", "PIX CPF FULANO"],
    ["vírgula depois do CPF com traço", "NOME, CPF 123 456 789-01, VALOR", "NOME, CPF VALOR"],
    ["vírgula num grupo", "PIX 123,456 789 01 FULANO", "PIX FULANO"],
    ["vírgula e ponto num grupo", "PIX 123.456,789 01 FULANO", "PIX FULANO"],
    ["x colado nos dígitos", "PIX 123x456x789x01 FULANO", "PIX FULANO"],
    ["ponto e vírgula entre dígitos", "PIX 123;456;789;01 FULANO", "PIX FULANO"],
    ["parênteses entre dígitos", "PIX 123(456)789[01] FULANO", "PIX FULANO"],
    ["ponto médio entre dígitos", "PIX 123·456·789·01 FULANO", "PIX FULANO"],
    ["separador com espaços em volta", "PIX 123 | 456 | 789 | 01 FULANO", "PIX FULANO"],
    ["parcial com círculos", "PIX ●●●.456.789-●● FULANO", "PIX FULANO"],
    ["CNPJ com travessão", "PAGTO 12.345.678/0001–95 LOJA", "PAGTO LOJA"],
  ])("FFN-T04-CA-22: %s", (_caso, entrada, esperado) => {
    const saida = limparDescricao(entrada);
    expect(saida).toBe(esperado);
    expect(saida).not.toMatch(/456|789|345|678/);
  });

  it("FFN-T04-CA-22: texto com apóstrofo, mais e vírgula fora de CPF segue legível", () => {
    expect(limparDescricao("PIX D'AVILA LOJA")).toBe("PIX D'AVILA LOJA");
    expect(limparDescricao("PAGTO WI+FI 2026-12-19")).toBe("PAGTO WI+FI 2026-12-19");
    expect(limparDescricao("VALOR 1.234,56, FULANO")).toBe("VALOR 1.234,56, FULANO");
    expect(limparDescricao("PAGTO 2026-12-19, 1.234,56")).toBe("PAGTO 2026-12-19, 1.234,56");
  });
});

describe("FFN-T04-CA-22 — entrada hostil é linear (ciclo 2 do review da B-069)", () => {
  it.each([
    ["vírgulas e um x no fim", `${",".repeat(200_000)}x`],
    ["x e vírgulas", `x${",".repeat(200_000)}x`],
    ["símbolos entre dígitos", `1${"; ".repeat(100_000)}x`],
    ["dígitos e símbolos alternados", "1;".repeat(100_000)],
  ])("FFN-T04-CA-22: %s", (_caso, entrada) => {
    const inicio = performance.now();
    limparDescricao(`PIX ${entrada}`);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });
});

describe("FFN-T04-CA-25 — CPF em grupos com número vizinho (FFN-B-071)", () => {
  it.each([
    ["2 dígitos antes", "PIX 12 529 982 247 25 FULANO"],
    ["5 dígitos antes", "PIX 12345 529 982 247 25 FULANO"],
    ["8 dígitos antes", "PIX 12345678 529 982 247 25 FULANO"],
    ["data antes", "PIX 2026-12-19 529 982 247 25 FULANO"],
    ["hora antes", "PIX 10:30:00 529 982 247 25 FULANO"],
    ["número depois", "PIX 529 982 247 25 12345 FULANO"],
    ["número antes e depois", "PIX 12345 529 982 247 25 12345 FULANO"],
  ])("FFN-T04-CA-25: %s", (_caso, entrada) => {
    const saida = limparDescricao(entrada);
    expect(saida).not.toMatch(/529|982|247/);
    expect(saida.split(" ")).not.toContain("25");
    expect(saida.startsWith("PIX")).toBe(true);
    expect(saida.endsWith("FULANO")).toBe(true);
  });

  it("FFN-T04-CA-25: valor, data, parcela, ponto e vírgula e texto sem número seguem intactos", () => {
    expect(limparDescricao("COMPRA R$ 1.234,56 LOJA")).toBe("COMPRA R$ 1.234,56 LOJA");
    expect(limparDescricao("PAGTO 2026-12-19")).toBe("PAGTO 2026-12-19");
    expect(limparDescricao("PARC 01/12 LOJA")).toBe("PARC 01/12 LOJA");
    expect(limparDescricao("LOJA; FILIAL")).toBe("LOJA; FILIAL");
    expect(limparDescricao("COMPRA SUPERMERCADO CENTRO")).toBe("COMPRA SUPERMERCADO CENTRO");
  });

  it("FFN-T04-CA-25: tokens longos de dígitos e janelas sobrepostas são lineares", () => {
    const entradas = [
      "1 ".repeat(100_000),
      `${"123 ".repeat(50_000)}25`,
      "12345678901234567890 ".repeat(20_000),
    ];
    for (const entrada of entradas) {
      const inicio = performance.now();
      limparDescricao(entrada);
      expect(performance.now() - inicio).toBeLessThan(2000);
    }
  });
});

describe("FFN-T04-CA-32 — símbolo colado no CPF em grupos", () => {
  const CPF_GRUPOS = [
    "PIX '529 982 247 25'",
    'PIX "529 982 247 25"',
    "PIX $529 982 247 25",
    "PIX +529 982 247 25",
    "PIX 529 982 247 25!",
    "PIX 529 982 247 25?",
    "PIX 529 982 247 25'",
    "PIX 529 982 247 25%",
    "PIX 529 982 247 25ª",
    "'529 982 247 25' JOAO",
    "529 982 247 25ª",
  ];

  it.each(CPF_GRUPOS)("FFN-T04-CA-32: %s não deixa dígito do CPF", (descricao) => {
    const limpo = limparDescricao(descricao);
    expect(limpo).not.toMatch(/\d/);
    expect(limpo).not.toContain("247");
  });

  it("FFN-T04-CA-32: o resto do texto continua legível", () => {
    expect(limparDescricao("PIX '529 982 247 25' JOAO")).toContain("JOAO");
  });

  it.each([
    ["R$ 1.234,56", "R$ 1.234,56"],
    ["2026-12-19", "2026-12-19"],
    ["PARC 01/12", "PARC 01/12"],
    ["LOJA; FILIAL", "LOJA; FILIAL"],
    ["PIX 12ª via", "PIX 12a via"],
    ["MERCADO CENTRAL", "MERCADO CENTRAL"],
  ])("FFN-T04-CA-32: preserva %s", (entrada, esperado) => {
    expect(limparDescricao(entrada)).toBe(esperado);
  });

  it("FFN-T04-CA-32: 50 mil tokens de símbolo são lidos em tempo linear", () => {
    const inicio = performance.now();
    limparDescricao(`PIX ${"'529 ".repeat(50_000)}`);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });
});

describe("FFN-T04-CA-32 — segunda rodada do revisor", () => {
  const CASOS = [
    "PIX 529 982 247 25-JOAO",
    "PIX JOAO-529 982 247 25",
    "PIX 529 982 247 25!JOAO",
    "PIX 529 982 247 25'JOAO",
    "PIX 529 982 247 25x",
    "PIX x529 982 247 25",
    "PIX 529 982 247/25!",
    "PIX 529 982 '247/25",
    "PIX 529 982 247 25#",
    "PIX @529 982 247 25",
    "PIX 529 982 247 25&",
    "PIX =529 982 247 25",
    "PIX <529 982 247 25>",
    "PIX (529 982 247 25",
  ];

  it.each(CASOS)("FFN-T04-CA-32: %s não deixa dígito do CPF", (descricao) => {
    const limpo = limparDescricao(descricao);
    expect(limpo).not.toContain("982");
    expect(limpo).not.toContain("247");
    expect(limpo).not.toMatch(/\b25\b/);
  });

  it.each([
    ["xxx.456.789-xx", ""],
    ["***.456.789-**", ""],
    ["R$ 1.234,56", "R$ 1.234,56"],
    ["2026-12-19", "2026-12-19"],
    ["PARC 01/12", "PARC 01/12"],
    ["LOJA; FILIAL", "LOJA; FILIAL"],
    ["COCA-COLA", "COCA-COLA"],
  ])("FFN-T04-CA-32: preserva %s", (entrada, esperado) => {
    expect(limparDescricao(entrada)).toBe(esperado);
  });
});

describe("FFN-T04-CA-32 — terceira rodada (regra estrutural)", () => {
  it.each([
    "PIX-529 982 247 25",
    "MAX-529 982 247 25",
    "PIX 529 982 247 25-XAVIER",
    "PIX$529 982 247 25",
    "PIX 529 982 247 25.JOAO",
    "PIX/529 982 247 25",
    "JOAO.529 982 247 25",
  ])("FFN-T04-CA-32: %s não deixa dígito do CPF", (descricao) => {
    expect(limparDescricao(descricao)).not.toMatch(/\d/);
  });

  it("FFN-T04-CA-32: 200 mil tokens a-1, 1-a e x1 em descrições de 2.000 caracteres, em tempo linear", () => {
    const bloco = "a-1 1-a x1 ".repeat(182);
    const inicio = performance.now();
    for (let i = 0; i < 200_000 / (3 * 182); i += 1) limparDescricao(bloco);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });
});

describe("FFN-T04-CA-36 — cartão com prefixo colado", () => {
  it.each([
    "CARTAO-1234 5678 9012 3456",
    "CARTAO*1234 5678 9012 3456",
    "CARTAO1234 5678 9012 3456",
  ])("FFN-T04-CA-36: %s sai com no máximo 4 dígitos e CARTAO legível", (descricao) => {
    const saida = limparDescricao(descricao);
    expect(saida).toContain("CARTAO");
    expect(saida.replace(/\D/g, "")).toBe("3456");
  });

  it.each([
    ["PARC 01/12", "PARC 01/12"],
    ["R$ 1.234,56", "R$ 1.234,56"],
    ["2026-12-19", "2026-12-19"],
    ["PARC1 2026-12-19 1234 5678 90", "PARC 1 2026-12-19 7890"],
  ])("FFN-T04-CA-36: preserva %s", (entrada, esperado) => {
    expect(limparDescricao(entrada)).toBe(esperado);
  });

  it("FFN-T04-CA-36: decisão 2, letra colada ao número já separa o grupo e só os 4 últimos ficam", () => {
    expect(limparDescricao("LOJA2 10 20 30 40")).toBe("LOJA 3040");
  });
});

describe("FFN-T04-CA-37 — texto do token marcado como documento", () => {
  it("FFN-T04-CA-37: mantém só o prefixo e o sufixo não numéricos", () => {
    expect(limparDescricao("SAQUE 24H AG-1234 CC-56789")).toBe("SAQUE H AG- CC-");
    expect(limparDescricao("PIX-529 982 247 25")).toBe("PIX-");
  });

  it.each(["PIX-529 982 247 25", "PIX 529 982 247 25-XAVIER", "JOAO.529 982 247 25"])(
    "FFN-T04-CA-37: %s não deixa dígito do documento",
    (descricao) => {
      expect(limparDescricao(descricao)).not.toMatch(/\d/);
    },
  );
});
