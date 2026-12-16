/** FFN-T06-CA-16 e CA-17 — alterar a visibilidade da meta aos filhos. */
import { describe, expect, it } from "vitest";

import type { Identidade } from "../../src/_plataforma/auth/identidade";
import { alterarMeta } from "../../src/metas/application/alterar-meta";
import type { RepositorioMetas } from "../../src/metas/application/repositorio-metas";
import type { Meta } from "../../src/metas/domain/meta";

const identidade = (papel: "adulto" | "filho"): Identidade => ({
  tipo: "membro",
  familiaId: "f",
  usuarioId: "u",
  papel,
});
const META: Meta = {
  id: "m",
  nome: "Viagem",
  contaReservaId: "c",
  valorAlvoCentavos: 800_000,
  prazo: null,
  criadaEm: "2026-12-01T00:00:00.000Z",
  visivelFilhos: false,
};

function repositorio(inicial: Meta | null = META) {
  let atual: Meta | undefined = inicial ?? undefined;
  const chamadas: boolean[] = [];
  const porta: RepositorioMetas = {
    listar: () => Promise.resolve([]),
    buscar: (familiaId, id) =>
      Promise.resolve(familiaId === "f" && atual?.id === id ? atual : undefined),
    criar: () => Promise.resolve(false),
    alterarVisibilidade: (_f, _id, visivel) => {
      chamadas.push(visivel);
      if (atual) atual = { ...atual, visivelFilhos: visivel };
      return Promise.resolve(true);
    },
  };
  return { porta, chamadas };
}

describe("FFN-T06-CA-16 — alterar a visibilidade", () => {
  it("FFN-T06-CA-16: devolve antes e depois com a meta inteira", async () => {
    const { porta } = repositorio();

    const mudanca = await alterarMeta(identidade("adulto"), "m", { visivelFilhos: true }, porta);

    expect(mudanca).toEqual({
      entidadeId: "m",
      antes: META,
      depois: { ...META, visivelFilhos: true },
    });
  });

  it("FFN-T06-CA-16: repetir o mesmo valor não gera auditoria (repetida)", async () => {
    const { porta } = repositorio();

    const mudanca = await alterarMeta(identidade("adulto"), "m", { visivelFilhos: false }, porta);

    expect(mudanca.repetida).toBe(true);
  });

  it("FFN-T06-CA-16: meta inexistente ou de outra família dá nao_encontrado", async () => {
    const { porta } = repositorio(null);

    await expect(
      alterarMeta(identidade("adulto"), "m", { visivelFilhos: true }, porta),
    ).rejects.toMatchObject({ codigo: "nao_encontrado" });
  });
});

describe("FFN-T06-CA-17 — só adultos alteram", () => {
  it("FFN-T06-CA-17: filho é recusado e nada é gravado", async () => {
    const { porta, chamadas } = repositorio();

    await expect(
      alterarMeta(identidade("filho"), "m", { visivelFilhos: true }, porta),
    ).rejects.toThrow();
    expect(chamadas).toEqual([]);
  });
});
