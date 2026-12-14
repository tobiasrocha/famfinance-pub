/** FFN-T06-CA-05 — risco do consumo em aritmética inteira. */
import { describe, expect, it } from "vitest";

import { faixaDoConsumo } from "../src/rotas/orcamento/faixa";

describe("FFN-T06-CA-05: faixaDoConsumo", () => {
  it.each([
    [79_000, 100_000, "ok"],
    [79_999, 100_000, "ok"],
    [80_000, 100_000, "perto"],
    [100_000, 100_000, "perto"],
    [100_001, 100_000, "estourou"],
    [0, 0, "ok"],
    [1, 0, "estourou"],
    [50_000, null, "sem-limite"],
  ] as const)("consumo %i, limite %s -> %s", (consumo, limite, faixa) => {
    expect(faixaDoConsumo(consumo, limite)).toBe(faixa);
  });
});
