/** FFN-T06-CA-03 — dois envios do mesmo id no mesmo milissegundo: só quem gravou audita. */
import { describe, expect, it, vi } from "vitest";

import type { Identidade } from "../../src/_plataforma/auth/identidade";
import { criarMeta } from "../../src/metas/application/criar-meta";
import type { RepositorioMetas } from "../../src/metas/application/repositorio-metas";
import type { Meta } from "../../src/metas/domain/meta";

const ADULTO: Identidade = { tipo: "membro", familiaId: "f", usuarioId: "u", papel: "adulto" };
const reservas = () =>
  Promise.resolve(
    new Map([["c", { nome: "Cofre", tipo: "cofrinho", arquivada: false, saldoCentavos: 0 }]]),
  );

describe("FFN-T06-CA-03 — intercalação de dois POST com o mesmo id", () => {
  it("FFN-T06-CA-03: perdeu a corrida (nada inserido) devolve repetida, mesmo com o mesmo criadaEm", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
    let gravada: Meta | undefined;
    const repositorio: RepositorioMetas = {
      listar: () => Promise.resolve([]),
      buscar: () => Promise.resolve(gravada),
      criar: (_f, meta) => {
        // O outro envio gravou no meio, com o mesmo instante.
        gravada = meta;
        return Promise.resolve(false);
      },
    };

    const mudanca = await criarMeta(
      ADULTO,
      "id",
      { nome: "Viagem", contaReservaId: "c", valorAlvoCentavos: 800_000 },
      repositorio,
      reservas,
      "2026-12-14",
    );
    vi.useRealTimers();

    expect(mudanca.repetida).toBe(true);
  });
});
