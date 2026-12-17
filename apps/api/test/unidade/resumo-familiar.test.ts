/** FFN-T09-CA-03 a CA-07 — regras e caso de uso do resumo familiar (B-033.1 e B-033.2). */
import { FalhaDeRegra } from "@famfinance/core";
import { describe, expect, it } from "vitest";

import type { Identidade, Papel } from "../../src/_plataforma/auth/identidade";
import {
  consultarResumoFamiliar,
  type PortasDoResumo,
} from "../../src/relatorios/application/consultar-resumo-familiar";
import {
  dicaDoDia,
  dicasAplicaveis,
  percentualPoupado,
  type DadosDaDica,
} from "../../src/relatorios/domain/resumo-familiar";

const BASE: DadosDaDica = {
  valorPoupadoCentavos: 0,
  percentual: null,
  metaPoupancaPercentual: null,
  despesasCentavos: 0,
  despesasMesAnteriorCentavos: 0,
  algumLimiteEstourado: false,
};

describe("percentual poupado", () => {
  it("FFN-T09-CA-04: poupado sobre receitas pagas, arredondado para baixo", () => {
    expect(percentualPoupado(72_000, 600_000)).toBe(12);
    expect(percentualPoupado(1_999, 10_000)).toBe(19);
    expect(percentualPoupado(0, 10_000)).toBe(0);
  });

  it("FFN-T09-CA-04: sem receita paga ou com mais resgates que aportes não há percentual", () => {
    expect(percentualPoupado(72_000, 0)).toBeNull();
    expect(percentualPoupado(-1, 600_000)).toBeNull();
  });
});

describe("dicas", () => {
  const todas = (dados: Partial<DadosDaDica>) => dicasAplicaveis({ ...BASE, ...dados });
  const [naoPoupou, geral] = todas({}) as [string, string];
  const [poupou] = todas({ valorPoupadoCentavos: 1 }) as [string];
  const acima = todas({ valorPoupadoCentavos: 1, percentual: 20, metaPoupancaPercentual: 15 })[1]!;
  const menos = todas({ despesasCentavos: 1, despesasMesAnteriorCentavos: 2 })[1]!;
  const mais = todas({ despesasCentavos: 2, despesasMesAnteriorCentavos: 1 })[1]!;
  const estourado = todas({ algumLimiteEstourado: true })[1]!;
  const catalogo = [poupou, acima, naoPoupou, menos, mais, estourado, geral];

  it("FFN-T09-CA-05: cada regra tem a sua frase, de um catálogo fixo", () => {
    expect(new Set(catalogo).size).toBe(7);
    expect(todas({})).toEqual([naoPoupou, geral]);
    expect(todas({ valorPoupadoCentavos: -5 })).toEqual([naoPoupou, geral]);
    expect(todas({ valorPoupadoCentavos: 1 })).toEqual([poupou, geral]);
    expect(todas({ valorPoupadoCentavos: 1, percentual: 15, metaPoupancaPercentual: 15 })).toEqual([
      poupou,
      geral,
    ]);
    expect(todas({ algumLimiteEstourado: true })).toEqual([naoPoupou, estourado, geral]);
  });

  it("FFN-T09-CA-05: sem gasto no mês passado não há comparação", () => {
    expect(todas({ despesasCentavos: 10 })).toEqual([naoPoupou, geral]);
    expect(todas({ despesasCentavos: 5, despesasMesAnteriorCentavos: 5 })).toEqual([
      naoPoupou,
      geral,
    ]);
  });

  it("FFN-T09-CA-05: troca uma vez por dia entre as que se aplicam", () => {
    const dados = { ...BASE, algumLimiteEstourado: true };
    const dias = ["2026-12-14", "2026-12-15", "2026-12-16"].map((dia) => dicaDoDia(dados, dia));
    expect(new Set(dias)).toEqual(new Set(dicasAplicaveis(dados)));
    expect(dicaDoDia(dados, "2026-12-14")).toBe(dias[0]);
    expect(dicaDoDia(dados, "2026-12-17")).toBe(dias[0]);
  });

  it("FFN-T09-CA-05: nenhuma frase traz número", () => {
    for (const frase of catalogo) expect(frase).not.toMatch(/\d|R\$|%/);
  });
});

const como = (papel: Papel): Identidade => ({
  tipo: "membro",
  usuarioId: "u1",
  familiaId: "fam-a",
  papel,
});

// 23h30 de 31/03 em São Paulo; em UTC já é abril.
const AGORA = new Date("2026-04-01T02:30:00.000Z");

function portasFalsas() {
  const chamadas: unknown[][] = [];
  const anotar = <T>(valor: T, ...chamada: unknown[]) => {
    chamadas.push(chamada);
    return Promise.resolve(valor);
  };
  const portas: PortasDoResumo = {
    poupado: {
      porMes: (familia, de, ate) =>
        anotar(new Map([["2026-03", 72_000]]), "poupado", familia, de, ate),
    },
    lancamentos: {
      totaisDoMes: (familia, mes) =>
        anotar(
          { pago: { receitasCentavos: 600_000, despesasCentavos: 1 } },
          "totais",
          familia,
          mes,
        ),
      despesasPagas: (familia, de, ate) => anotar(100, "despesas", familia, de, ate),
    },
    orcamento: {
      doMes: (familia, mes) =>
        anotar([{ limiteCentavos: 10, consumoCentavos: 5 }], "orcamento", familia, mes),
    },
    metas: {
      // Campos a mais na porta não podem chegar à resposta.
      visiveisAosFilhos: (familia) =>
        anotar(
          [
            {
              nome: "Viagem",
              progressoPercentual: 25,
              atingida: false,
              saldoCentavos: 200_000,
              contaNome: "Cofrinho",
            },
          ],
          "metas",
          familia,
        ),
      metaDePoupanca: (familia) => anotar(15, "meta", familia),
    },
  };
  return { portas, chamadas };
}

describe("caso de uso do resumo", () => {
  it("FFN-T09-CA-03 / CA-06: devolve exatamente os campos do contrato", async () => {
    const { portas } = portasFalsas();

    const resumo = await consultarResumoFamiliar(como("filho"), portas, AGORA);

    expect(resumo).toEqual({
      mes: "2026-03",
      valorPoupadoCentavos: 72_000,
      percentual: 12,
      metaPoupancaPercentual: 15,
      metas: [{ nome: "Viagem", progressoPercentual: 25, atingida: false }],
      dica: expect.any(String) as string,
    });
    expect(Object.keys(resumo.metas[0]!)).toEqual(["nome", "progressoPercentual", "atingida"]);
  });

  it("FFN-T09-CA-05: compara os gastos com o mês anterior até o mesmo dia", async () => {
    const { portas, chamadas } = portasFalsas();

    await consultarResumoFamiliar(como("filho"), portas, AGORA);

    expect(chamadas.filter(([nome]) => nome === "despesas")).toEqual([
      ["despesas", "fam-a", "2026-03-01", "2026-03-31"],
      ["despesas", "fam-a", "2026-02-01", "2026-02-28"],
    ]);
  });

  it("FFN-T09-CA-06: sem cadastro é recusado antes de qualquer leitura", async () => {
    const { portas, chamadas } = portasFalsas();

    await expect(
      consultarResumoFamiliar({ tipo: "sem_cadastro", email: "x@example.com" }, portas, AGORA),
    ).rejects.toThrow(FalhaDeRegra);
    expect(chamadas).toEqual([]);
  });
});
