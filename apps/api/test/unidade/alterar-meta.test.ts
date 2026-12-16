/** FFN-T06-CA-16 a CA-24 — editar, trocar a conta, arquivar e desarquivar a meta. */
import { describe, expect, it } from "vitest";

import type { Identidade } from "../../src/_plataforma/auth/identidade";
import { alterarMeta } from "../../src/metas/application/alterar-meta";
import type {
  CamposDaMeta,
  RepositorioMetas,
  ReservasDaFamilia,
} from "../../src/metas/application/repositorio-metas";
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
  prazo: "2027-12",
  criadaEm: "2026-12-01T00:00:00.000Z",
  visivelFilhos: false,
  arquivadaEm: null,
};
const HOJE = "2026-12-15";

const conta = (tipo: string, arquivada = false) => ({
  nome: tipo,
  tipo,
  arquivada,
  saldoCentavos: 0,
});
const reservas: ReservasDaFamilia = () =>
  Promise.resolve(
    new Map([
      ["c", conta("cofrinho")],
      ["b", conta("cofrinho")],
      ["corrente", conta("corrente")],
      ["velha", conta("investimento", true)],
    ]),
  );

function repositorio(inicial: Meta | null = META) {
  let atual: Meta | undefined = inicial ?? undefined;
  const chamadas: CamposDaMeta[] = [];
  const porta: RepositorioMetas = {
    listar: () => Promise.resolve([]),
    buscar: (familiaId, id) =>
      Promise.resolve(familiaId === "f" && atual?.id === id ? atual : undefined),
    criar: () => Promise.resolve(false),
    atualizar: (_f, _id, campos) => {
      chamadas.push(campos);
      if (atual) atual = { ...atual, ...campos };
      return Promise.resolve(true);
    },
  };
  return { porta, chamadas };
}

const alterar = (
  entrada: Parameters<typeof alterarMeta>[2],
  porta: RepositorioMetas,
  papel: "adulto" | "filho" = "adulto",
  id = "m",
) => alterarMeta(identidade(papel), id, entrada, porta, reservas, HOJE);

describe("FFN-T06-CA-16 — visibilidade", () => {
  it("FFN-T06-CA-16: devolve antes e depois com a meta inteira", async () => {
    const { porta } = repositorio();

    const mudanca = await alterar({ visivelFilhos: true }, porta);

    expect(mudanca).toEqual({
      entidadeId: "m",
      antes: META,
      depois: { ...META, visivelFilhos: true },
    });
  });

  it("FFN-T06-CA-16: meta inexistente ou de outra família dá nao_encontrado", async () => {
    const { porta } = repositorio(null);

    await expect(alterar({ visivelFilhos: true }, porta)).rejects.toMatchObject({
      codigo: "nao_encontrado",
    });
  });
});

describe("FFN-T06-CA-17 e CA-23 — só adultos alteram", () => {
  it("FFN-T06-CA-23: filho é recusado e nada é gravado", async () => {
    const { porta, chamadas } = repositorio();

    await expect(alterar({ nome: "X" }, porta, "filho")).rejects.toThrow();
    expect(chamadas).toEqual([]);
  });
});

describe("FFN-T06-CA-18 — editar nome, valor e prazo", () => {
  it("FFN-T06-CA-18: grava só o que mudou e devolve antes e depois", async () => {
    const { porta, chamadas } = repositorio();

    const mudanca = await alterar(
      { nome: "Viagem Europa", valorAlvoCentavos: 1_000_000, prazo: "2028-06", visivelFilhos: false },
      porta,
    );

    expect(chamadas).toEqual([
      { nome: "Viagem Europa", valorAlvoCentavos: 1_000_000, prazo: "2028-06" },
    ]);
    expect(mudanca.antes).toEqual(META);
    expect(mudanca.depois).toEqual({
      ...META,
      nome: "Viagem Europa",
      valorAlvoCentavos: 1_000_000,
      prazo: "2028-06",
    });
  });
});

describe("FFN-T06-CA-19 — trocar a conta de reserva", () => {
  it("FFN-T06-CA-19: aceita outra reserva ativa", async () => {
    const { porta } = repositorio();

    const mudanca = await alterar({ contaReservaId: "b" }, porta);

    expect(mudanca.depois?.contaReservaId).toBe("b");
  });

  it("FFN-T06-CA-19: conta corrente ou reserva arquivada dá regra e nada é gravado", async () => {
    const { porta, chamadas } = repositorio();

    for (const contaReservaId of ["corrente", "velha"]) {
      await expect(alterar({ contaReservaId }, porta)).rejects.toMatchObject({ codigo: "regra" });
    }
    expect(chamadas).toEqual([]);
  });

  it("FFN-T06-CA-19: conta de outra família ou inexistente dá nao_encontrado", async () => {
    const { porta } = repositorio();

    await expect(alterar({ contaReservaId: "alheia" }, porta)).rejects.toMatchObject({
      codigo: "nao_encontrado",
    });
  });

  it("FFN-T06-CA-19: conta igual à atual não é revalidada (reserva arquivada depois)", async () => {
    const { porta } = repositorio({ ...META, contaReservaId: "velha" });

    const mudanca = await alterar({ contaReservaId: "velha", nome: "Novo" }, porta);

    expect(mudanca.depois?.nome).toBe("Novo");
  });
});

describe("FFN-T06-CA-20 — prazo vencido só é recusado quando muda", () => {
  const vencida = { ...META, prazo: "2026-01" };

  it("FFN-T06-CA-20: editar nome e valor com o prazo vencido é aceito, inclusive reenviando o prazo", async () => {
    const { porta } = repositorio(vencida);

    const mudanca = await alterar({ nome: "Novo", valorAlvoCentavos: 1, prazo: "2026-01" }, porta);

    expect(mudanca.depois).toMatchObject({ nome: "Novo", valorAlvoCentavos: 1, prazo: "2026-01" });
  });

  it("FFN-T06-CA-20: mudar o prazo para antes do mês atual dá regra", async () => {
    const { porta, chamadas } = repositorio();

    await expect(alterar({ prazo: "2026-11" }, porta)).rejects.toMatchObject({ codigo: "regra" });
    expect(chamadas).toEqual([]);
  });

  it("FFN-T06-CA-20: prazo no mês atual é aceito e null remove o prazo", async () => {
    const { porta } = repositorio();

    const atual = await alterar({ prazo: "2026-12" }, porta);
    const removido = await alterar({ prazo: null }, porta);

    expect(atual.depois?.prazo).toBe("2026-12");
    expect(removido.depois?.prazo).toBeNull();
  });
});

describe("FFN-T06-CA-21 — arquivar e desarquivar", () => {
  it("FFN-T06-CA-21: arquivar grava o instante e desarquivar volta a nulo", async () => {
    const { porta } = repositorio();

    const arquivada = await alterar({ arquivada: true }, porta);
    const ativa = await alterar({ arquivada: false }, porta);

    expect(arquivada.depois?.arquivadaEm).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(ativa.antes?.arquivadaEm).toBe(arquivada.depois?.arquivadaEm);
    expect(ativa.depois?.arquivadaEm).toBeNull();
  });
});

describe("FFN-T06-CA-24 — nada mudou", () => {
  it("FFN-T06-CA-24: repetir a mesma edição devolve repetida e não grava", async () => {
    const { porta, chamadas } = repositorio();
    await alterar({ nome: "Outro" }, porta);

    const segunda = await alterar({ nome: "Outro" }, porta);

    expect(segunda.repetida).toBe(true);
    expect(chamadas).toHaveLength(1);
  });

  it("FFN-T06-CA-24: arquivar a já arquivada e desarquivar a ativa são repetidas", async () => {
    const { porta } = repositorio({ ...META, arquivadaEm: "2026-12-10T00:00:00.000Z" });

    const arquivar = await alterar({ arquivada: true }, porta);
    const { porta: ativa } = repositorio();
    const desarquivar = await alterar({ arquivada: false }, ativa);

    expect([arquivar.repetida, desarquivar.repetida]).toEqual([true, true]);
  });
});
