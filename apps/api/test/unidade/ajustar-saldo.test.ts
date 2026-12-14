/** FFN-T07-CA-03 — a trava por contagem: o ajuste que perde a corrida vira 409 `estado`. */
import { FalhaDeRegra } from "@famfinance/core";
import { describe, expect, it } from "vitest";

import type { Identidade } from "../../src/_plataforma/auth/identidade";
import { ajustarSaldo } from "../../src/contas/application/ajustar-saldo";
import type { RepositorioAjustes } from "../../src/contas/application/repositorio-ajustes";
import type { MovimentoPorConta } from "../../src/contas/application/repositorio-contas";
import type { RepositorioContas } from "../../src/contas/application/repositorio-contas";

const ADULTO: Identidade = { tipo: "membro", familiaId: "f", usuarioId: "u", papel: "adulto" };

const contas: RepositorioContas = {
  listar: () => Promise.resolve([]),
  buscar: (_familiaId, id) =>
    Promise.resolve({
      id,
      nome: id,
      tipo: "investimento",
      banco: null,
      finalConta: null,
      saldoInicialCentavos: 100,
      arquivadaEm: null,
    }),
  criar: () => Promise.resolve(true),
  alterar: () => Promise.resolve(),
};
const movimentos: MovimentoPorConta = { somar: () => Promise.resolve(new Map()) };

describe("FFN-T07-CA-03 — intercalação de dois ajustes da mesma conta", () => {
  it("FFN-T07-CA-03: trava recusada vira FalhaDeRegra estado e repassa a contagem lida", async () => {
    const lidas: number[] = [];
    const ajustes: RepositorioAjustes = {
      contar: () => Promise.resolve(3),
      buscar: () => Promise.resolve(undefined),
      criar: (_f, _a, _u, ajustesLidos) => {
        lidas.push(ajustesLidos);
        return Promise.resolve(false);
      },
    };

    const tentativa = ajustarSaldo(
      ADULTO,
      "id",
      "c",
      { novoSaldoCentavos: 130, data: "2020-01-01" },
      contas,
      movimentos,
      ajustes,
    );

    await expect(tentativa).rejects.toEqual(new FalhaDeRegra("estado"));
    expect(lidas).toEqual([3]);
  });
});
