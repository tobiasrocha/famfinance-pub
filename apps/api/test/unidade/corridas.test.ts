/**
 * FFN-ADR-011 — dois envios ao mesmo tempo: quem chega depois recebe o que já foi gravado.
 * No banco de teste isso depende de sorte; com repositórios de mentira, não.
 */
import { describe, expect, it } from "vitest";

import type { Identidade } from "../../src/_plataforma/auth/identidade";
import type { RepositorioContas } from "../../src/contas/application/repositorio-contas";
import type { RepositorioTransferencias } from "../../src/contas/application/repositorio-transferencias";
import {
  cancelarTransferencia,
  registrarTransferencia,
} from "../../src/contas/application/transferencias";
import type { Transferencia } from "../../src/contas/domain/transferencia";
import { criarParcelamento } from "../../src/lancamentos/application/criar-parcelamento";
import { criarRecorrencia } from "../../src/lancamentos/application/recorrencias";
import type { Lancamento } from "../../src/lancamentos/domain/lancamento";
import type { Recorrencia } from "../../src/lancamentos/domain/recorrencia";

const ADULTO: Identidade = { tipo: "membro", familiaId: "f", usuarioId: "u", papel: "adulto" };

const TRANSFERENCIA: Transferencia = {
  id: "t",
  contaOrigemId: "a",
  contaDestinoId: "b",
  valorCentavos: 100,
  data: "2026-12-08",
  tipo: "comum",
  canceladaEm: null,
};

const contas: RepositorioContas = {
  listar: () => Promise.resolve([]),
  buscar: (_familiaId, id) =>
    Promise.resolve({
      id,
      nome: id,
      tipo: "corrente",
      banco: null,
      finalConta: null,
      saldoInicialCentavos: 0,
      arquivadaEm: null,
    }),
  criar: () => Promise.resolve(true),
  alterar: () => Promise.resolve(),
};

/** `respostas`: o que cada busca devolve, na ordem. A gravação sempre perde a corrida. */
function transferencias(...respostas: (Transferencia | undefined)[]): RepositorioTransferencias {
  return {
    buscar: () => Promise.resolve(respostas.shift()),
    listar: () => Promise.resolve([]),
    criar: () => Promise.resolve(false),
    cancelar: () => Promise.resolve(false),
    poupado: () => Promise.resolve(0),
  };
}

const registrar = (repositorio: RepositorioTransferencias) =>
  registrarTransferencia(ADULTO, "t", TRANSFERENCIA, contas, repositorio);

describe("FFN-ADR-011 — transferências", () => {
  it("FFN-ADR-011: quem perde a corrida recebe a que ficou", async () => {
    await expect(registrar(transferencias(undefined, TRANSFERENCIA))).resolves.toMatchObject({
      repetida: true,
      depois: TRANSFERENCIA,
    });
  });

  it("FFN-08: id de outra família não revela nada", async () => {
    await expect(registrar(transferencias())).rejects.toMatchObject({ codigo: "estado" });
  });

  it("FFN-ADR-011: dois cancelamentos ao mesmo tempo contam uma vez", async () => {
    const cancelada = { ...TRANSFERENCIA, canceladaEm: "2026-12-08T10:00:00Z" };

    await expect(
      cancelarTransferencia(ADULTO, "t", transferencias(TRANSFERENCIA, cancelada)),
    ).resolves.toMatchObject({ repetida: true, depois: cancelada });
    await expect(
      cancelarTransferencia(ADULTO, "t", transferencias(TRANSFERENCIA)),
    ).resolves.toMatchObject({ repetida: true });
    await expect(cancelarTransferencia(ADULTO, "t", transferencias())).rejects.toMatchObject({
      codigo: "nao_encontrado",
    });
  });
});

const NOVO = {
  tipo: "despesa" as const,
  contaId: "c",
  categoriaId: "k",
  totalCentavos: 100,
  parcelas: 2,
  primeiroVencimento: "2026-12-08",
};

interface Cenario {
  conta?: boolean;
  categoria?: boolean;
  tipo?: "despesa" | "receita";
}

function parcelar(respostas: Lancamento[][], cenario: Cenario = {}) {
  const { conta = false, categoria = false, tipo = "despesa" } = cenario;
  return criarParcelamento(ADULTO, "p", NOVO, {
    parcelamentos: {
      parcelas: () => Promise.resolve(respostas.shift() ?? []),
      criar: () => Promise.resolve(false),
    },
    contas: { buscar: () => Promise.resolve({ arquivada: conta }) },
    categorias: { buscar: () => Promise.resolve({ nome: "Casa", tipo, arquivada: categoria }) },
  });
}

describe("FFN-RF-005 — parcelamento", () => {
  it("FFN-ADR-011: quem perde a corrida recebe as parcelas gravadas", async () => {
    const gravada = { id: "l1" } as Lancamento;

    await expect(parcelar([[], [gravada]])).resolves.toMatchObject({
      repetida: true,
      depois: { id: "p", lancamentos: [gravada] },
    });
  });

  it("FFN-08: id de outra família não revela nada", async () => {
    await expect(parcelar([])).rejects.toMatchObject({ codigo: "estado" });
  });

  it.each([
    [{ conta: true }, "conta_arquivada"],
    [{ categoria: true }, "categoria_arquivada"],
    [{ tipo: "receita" as const }, "tipo_categoria"],
  ])("FFN-RF-005: recusa %o", async (opcoes, codigo) => {
    await expect(parcelar([], opcoes)).rejects.toMatchObject({ codigo });
  });
});

function repetir(buscas: (Recorrencia | undefined)[], cenario: Cenario = {}) {
  const { conta = false, categoria = false } = cenario;
  const nova = { ...NOVO, valorCentavos: 100, diaDoMes: 8, inicio: "2026-12-08" };
  return criarRecorrencia(ADULTO, "r", nova, "2026-12-08", {
    recorrencias: {
      buscar: () => Promise.resolve(buscas.shift()),
      listar: () => Promise.resolve([]),
      previstos: () => Promise.resolve([]),
      criar: () => Promise.resolve(false),
      gerar: () => Promise.resolve(0),
      alterar: () => Promise.resolve(),
      familiasComAtivas: () => Promise.resolve([]),
    },
    contas: { buscar: () => Promise.resolve({ arquivada: conta }) },
    categorias: {
      buscar: () => Promise.resolve({ nome: "Casa", tipo: "despesa", arquivada: categoria }),
    },
  });
}

describe("FFN-RF-006 — recorrência", () => {
  it("FFN-ADR-011: quem perde a corrida recebe a que ficou", async () => {
    await expect(repetir([undefined, { id: "r" } as Recorrencia])).resolves.toMatchObject({
      repetida: true,
    });
  });

  it("FFN-08: id de outra família não revela nada", async () => {
    await expect(repetir([])).rejects.toMatchObject({ codigo: "estado" });
  });

  it.each([
    [{ conta: true }, "conta_arquivada"],
    [{ categoria: true }, "categoria_arquivada"],
  ])("FFN-RF-006: recusa %o", async (opcoes, codigo) => {
    await expect(repetir([], opcoes)).rejects.toMatchObject({ codigo });
  });
});
