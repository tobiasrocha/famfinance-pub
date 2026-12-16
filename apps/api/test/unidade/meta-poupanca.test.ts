/** FFN-T06-CA-14 e CA-17 — meta de poupança da família em % da receita (B-048.2). */
import { describe, expect, it } from "vitest";

import type { Identidade, Papel } from "../../src/_plataforma/auth/identidade";
import {
  consultarMetaPoupanca,
  definirMetaPoupanca,
} from "../../src/metas/application/meta-poupanca";
import type { RepositorioMetaPoupanca } from "../../src/metas/application/repositorio-meta-poupanca";

const como = (papel: Papel): Identidade => ({
  tipo: "membro",
  usuarioId: "u1",
  familiaId: "fam-a",
  papel,
});

function repositorioFalso(inicial: number | null = null) {
  const valores = new Map([["fam-a", inicial]]);
  const gravacoes: (number | null)[] = [];
  const repositorio: RepositorioMetaPoupanca = {
    ler: (familiaId) => Promise.resolve(valores.get(familiaId) ?? null),
    definir: (familiaId, percentual) => {
      gravacoes.push(percentual);
      valores.set(familiaId, percentual);
      return Promise.resolve();
    },
  };
  return { repositorio, gravacoes };
}

describe("meta de poupança", () => {
  it.each([1, 15, 100])("FFN-T06-CA-14: aceita %i%%", async (percentual) => {
    const { repositorio } = repositorioFalso();

    expect(await definirMetaPoupanca(como("adulto"), percentual, repositorio)).toEqual({
      entidadeId: "fam-a",
      antes: { percentual: null },
      depois: { percentual },
    });
    expect(await consultarMetaPoupanca(como("administrador"), repositorio)).toEqual({ percentual });
  });

  it.each([0, 101, -5, 15.5])("FFN-T06-CA-14: recusa %d sem gravar", async (percentual) => {
    const { repositorio, gravacoes } = repositorioFalso(15);

    await expect(
      definirMetaPoupanca(como("adulto"), percentual, repositorio),
    ).rejects.toMatchObject({ codigo: "regra" });
    expect(gravacoes).toEqual([]);
  });

  it("FFN-T06-CA-14: nulo remove a meta", async () => {
    const { repositorio, gravacoes } = repositorioFalso(15);

    expect(await definirMetaPoupanca(como("adulto"), null, repositorio)).toMatchObject({
      antes: { percentual: 15 },
      depois: { percentual: null },
    });
    expect(gravacoes).toEqual([null]);
  });

  it("FFN-T06-CA-14: repetir o mesmo valor não grava nem audita", async () => {
    const { repositorio, gravacoes } = repositorioFalso(15);

    expect(await definirMetaPoupanca(como("adulto"), 15, repositorio)).toMatchObject({
      repetida: true,
    });
    expect(gravacoes).toEqual([]);
  });

  it("FFN-T06-CA-17: filho não consulta nem define", async () => {
    const { repositorio, gravacoes } = repositorioFalso(15);

    await expect(consultarMetaPoupanca(como("filho"), repositorio)).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    await expect(definirMetaPoupanca(como("filho"), 20, repositorio)).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    expect(gravacoes).toEqual([]);
  });
});
