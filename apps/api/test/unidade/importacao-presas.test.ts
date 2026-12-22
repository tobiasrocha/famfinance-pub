/** FFN-T04-CA-24 (FFN-B-070) — o Cron encerra importações presas. */
import { describe, expect, it } from "vitest";

import {
  encerrarImportacoesPresas,
  TEMPO_MAXIMO_HORAS,
} from "../../src/importacao/application/encerrar-importacoes-presas";
import type { RepositorioRetencaoImportacoes } from "../../src/importacao/application/portas";

const AGORA = new Date("2026-12-22T06:00:00.000Z");

function montar(encerradas = 3) {
  const cortes: string[] = [];
  const repo: RepositorioRetencaoImportacoes = {
    listarComArquivoAntesDe: () => Promise.resolve([]),
    anularChave: () => Promise.resolve(),
    encerrarPresas(corte) {
      cortes.push(corte);
      return Promise.resolve(encerradas);
    },
  };
  return { repo, cortes };
}

describe("encerrarImportacoesPresas", () => {
  it("FFN-T04-CA-24: o corte é exatamente 2 horas antes de agora e devolve a contagem", async () => {
    const { repo, cortes } = montar();
    const r = await encerrarImportacoesPresas(repo, AGORA);
    expect(TEMPO_MAXIMO_HORAS).toBe(2);
    expect(cortes).toEqual(["2026-12-22T04:00:00.000Z"]);
    expect(r).toEqual({ encerradas: 3 });
  });
});
