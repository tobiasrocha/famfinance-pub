/** FFN-T08-CA-04 — porcentagem do limite, em inteiros (FFN-B-043). */
import { describe, expect, it } from "vitest";

import { percentualDoLimite } from "../../src/relatorios/domain/categoria-orcamento";

describe("percentualDoLimite", () => {
  it.each([
    [79, 100, 79],
    [80, 100, 80],
    [100, 100, 100],
    [101, 100, 101],
    [799, 1000, 79],
    [1001, 1000, 100],
    [0, 1000, 0],
  ])("FFN-T08-CA-04: gasto %i de limite %i vale %i%%", (gasto, limite, esperado) => {
    expect(percentualDoLimite(gasto, limite)).toBe(esperado);
  });

  it("FFN-T08-CA-04: limite 0 ou ausente não tem porcentagem", () => {
    expect(percentualDoLimite(500, 0)).toBeNull();
    expect(percentualDoLimite(500, null)).toBeNull();
  });
});
