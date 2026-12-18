/** FFN-T04-CA-06 e CA-09 — conversões de data e valor. */
import { describe, expect, it } from "vitest";

import { dataCsv, dataOfx, valorEmCentavos } from "../../src/importacao/domain/converter";

describe("FFN-T04-CA-06 — dataOfx", () => {
  it.each([
    ["20260302", "2026-03-02"],
    ["20260302000000[-3:BRT]", "2026-03-02"],
    ["20260230", null],
    ["2026030", null],
    ["202603021", null],
    ["", null],
  ])("FFN-T04-CA-06: %j", (entrada, esperado) => expect(dataOfx(entrada)).toBe(esperado));
});

describe("FFN-T04-CA-09 — dataCsv", () => {
  it.each([
    ["20260302", "2026-03-02"],
    ["2026-03-02", "2026-03-02"],
    ["02/03/2026", "2026-03-02"],
    ["30/02/2026", null],
    ["2/3/2026", null],
  ])("FFN-T04-CA-09: %j", (entrada, esperado) => expect(dataCsv(entrada)).toBe(esperado));
});

describe("FFN-T04-CA-09 — valorEmCentavos", () => {
  it.each([
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["-150.75", -15075],
    ["2000,5", 200050],
    ["0.07", 7],
    ["1.234", null],
    ["1.005", null],
    ["abc", null],
    ["", null],
    ["99999999999999999999", null],
  ])("FFN-T04-CA-09: %j", (entrada, esperado) => expect(valorEmCentavos(entrada)).toBe(esperado));

  it("FFN-T04-CA-09: -0,00 não vira -0", () => {
    expect(Object.is(valorEmCentavos("-0,00"), 0)).toBe(true);
  });
});
