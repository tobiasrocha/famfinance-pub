/** FFN-T08-CA-12 — escala comum das barras do relatório. */
import { describe, expect, it } from "vitest";

import { maximoDaEscala, posicaoNaEscala } from "../src/rotas/relatorios/escala";

describe("FFN-T08-CA-12: escala das barras", () => {
  it("o maior valor entre gastos e limites vira 100%", () => {
    const itens = [
      { gastoCentavos: 120_000, limiteCentavos: 150_000 },
      { gastoCentavos: 30_000, limiteCentavos: null },
    ];
    const max = maximoDaEscala(itens);
    expect(max).toBe(150_000);
    expect(posicaoNaEscala(150_000, max)).toBe(100);
    expect(posicaoNaEscala(120_000, max)).toBe(80);
    expect(posicaoNaEscala(30_000, max)).toBe(20);
  });

  it("sem valores a escala é zero e nada passa de 100", () => {
    expect(maximoDaEscala([])).toBe(0);
    expect(posicaoNaEscala(500, 0)).toBe(0);
    expect(posicaoNaEscala(500, 100)).toBe(100);
  });
});
