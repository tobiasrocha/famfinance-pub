/** FFN-02 / FFN-04 — tipos compartilhados e erros. */
import {
  ehCentavos,
  ehDataIso,
  ehUlid,
  FalhaDeRegra,
  formatarReais,
  gerarUlid,
  hojeEmSaoPaulo,
  lerCentavos,
} from "@famfinance/core";
import { describe, expect, it } from "vitest";

import { problema } from "../../src/_plataforma/erros/problema";
import { respostaDeFalha } from "../../src/_plataforma/erros/falhas";

describe("FFN-04 — datas de calendário", () => {
  it.each([
    ["2026-12-08T02:59:59.999Z", "2026-12-07"],
    ["2026-12-08T03:00:00.000Z", "2026-12-08"],
    ["2027-01-01T01:00:00.000Z", "2026-12-31"],
  ])("FFN-04: às %s, hoje em São Paulo é %s", (instante, dia) => {
    expect(hojeEmSaoPaulo(new Date(instante))).toBe(dia);
  });

  it.each(["2026-12-07", "2028-02-29"])("FFN-04: aceita %s", (data) => {
    expect(ehDataIso(data)).toBe(true);
  });

  it.each(["2027-02-29", "2026-13-01", "2026-04-31", "07/12/2026", "2026-1-5", ""])(
    "FFN-04: recusa %j",
    (data) => {
      expect(ehDataIso(data)).toBe(false);
    },
  );
});

describe("FFN-04 — dinheiro em centavos", () => {
  it("FFN-04: só inteiro seguro é valor em centavos", () => {
    expect([0, -150, 4590].every(ehCentavos)).toBe(true);
    expect([45.9, NaN, Infinity, 2 ** 53].some(ehCentavos)).toBe(false);
  });

  it("FFN-04: formata em reais", () => {
    const semEspacoDuro = (texto: string) => texto.replace(/\s/g, " ");

    expect(semEspacoDuro(formatarReais(4590))).toBe("R$ 45,90");
    expect(semEspacoDuro(formatarReais(-123456789))).toBe("-R$ 1.234.567,89");
    expect(semEspacoDuro(formatarReais(5))).toBe("R$ 0,05");
  });
});

describe("FFN-04 — valor digitado", () => {
  it.each([
    ["45", 4500],
    ["45,9", 4590],
    ["45,90", 4590],
    ["1.234,56", 123456],
    ["1234,56", 123456],
    ["1.500", 150000],
    ["R$ 0,05", 5],
    ["-320,50", -32050],
    ["-0", 0],
  ])("FFN-04: %j vale %i centavos", (texto, centavos) => {
    expect(lerCentavos(texto)).toBe(centavos);
  });

  it.each(["", "abc", "45.90", "1,234", "1.23,45", "12,", "--1", "9".repeat(20)])(
    "FFN-04: recusa %j",
    (texto) => {
      expect(lerCentavos(texto)).toBeUndefined();
    },
  );
});

describe("FFN-ADR-011 — ULID", () => {
  it("FFN-ADR-011: gerado é válido e ordenado pelo tempo", () => {
    const antes = gerarUlid(1_000);
    const depois = gerarUlid(2_000);

    expect(ehUlid(antes) && ehUlid(depois)).toBe(true);
    expect(antes < depois).toBe(true);
  });

  it.each(["", "abc", "01jaaaaaaaaaaaaaaaaaaaaaaa", "8".repeat(26), "I".repeat(26)])(
    "FFN-ADR-011: recusa %j",
    (valor) => {
      expect(ehUlid(valor)).toBe(false);
    },
  );
});

describe("FFN-05 — erros com código", () => {
  it.each([
    ["conta_arquivada", 422],
    ["nome_em_uso", 409],
    ["arquivo_grande", 413],
    ["limite", 429],
  ] as const)("FFN-05: %s responde %i com o código", async (codigo, status) => {
    const resposta = respostaDeFalha(new FalhaDeRegra(codigo));

    expect(resposta?.status).toBe(status);
    expect(await resposta?.json()).toMatchObject({ status, codigo });
  });

  it("FFN-05: 400, 403 e 404 já trazem o código; 500 não", async () => {
    const codigoDe = async (status: 400 | 403 | 404 | 500) =>
      ((await problema(status).json()) as { codigo?: string }).codigo;

    expect(await Promise.all([400, 403, 404, 500].map((s) => codigoDe(s as 400)))).toEqual([
      "validacao",
      "sem_permissao",
      "nao_encontrado",
      undefined,
    ]);
  });

  it("FFN-07: erro desconhecido não vira resposta de regra", () => {
    expect(respostaDeFalha(new Error("detalhe interno"))).toBeUndefined();
  });
});
