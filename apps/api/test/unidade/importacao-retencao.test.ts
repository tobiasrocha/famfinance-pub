/** FFN-T04-CA-17 (FFN-B-067) — apagar o arquivo bruto após 13 meses. */
import { describe, expect, it } from "vitest";

import { apagarArquivosAntigos } from "../../src/importacao/application/apagar-arquivos-antigos";
import type { RepositorioRetencaoImportacoes } from "../../src/importacao/application/portas";

const AGORA = new Date("2026-12-19T06:00:00.000Z");

interface Item {
  id: string;
  familiaId: string;
  chaveR2: string;
}

function montar(itens: Item[], { r2Falha = [] as string[], anularFalha = false } = {}) {
  const chamadas = { corte: "", limite: 0, apagadasR2: [] as string[], anuladas: [] as string[] };
  const repo: RepositorioRetencaoImportacoes = {
    listarComArquivoAntesDe(corte, limite) {
      chamadas.corte = corte;
      chamadas.limite = limite;
      return Promise.resolve(itens.slice(0, limite));
    },
    anularChave(familiaId, id) {
      if (anularFalha) return Promise.reject(new Error("d1"));
      chamadas.anuladas.push(`${familiaId}/${id}`);
      return Promise.resolve();
    },
    encerrarPresas: () => Promise.resolve(0),
  };
  const armazenamento = {
    apagar(chave: string) {
      if (r2Falha.includes(chave)) return Promise.reject(new Error("r2"));
      chamadas.apagadasR2.push(chave);
      return Promise.resolve();
    },
  };
  return { repo, armazenamento, chamadas };
}

const item = (id: string, familiaId = "fam-a"): Item => ({
  id,
  familiaId,
  chaveR2: `extratos/${familiaId}/${id}`,
});

describe("apagarArquivosAntigos", () => {
  it("FFN-T04-CA-17: o corte é 13 meses antes de agora e apaga no R2 e anula a chave", async () => {
    const { repo, armazenamento, chamadas } = montar([item("i1")]);
    const r = await apagarArquivosAntigos(repo, armazenamento, AGORA);
    expect(chamadas.corte).toBe("2025-11-19T06:00:00.000Z");
    expect(chamadas.apagadasR2).toEqual(["extratos/fam-a/i1"]);
    expect(chamadas.anuladas).toEqual(["fam-a/i1"]);
    expect(r).toEqual({ apagados: 1, falhas: 0 });
  });

  it("FFN-T04-CA-17: se o R2 falha, a chave não é anulada e os outros seguem", async () => {
    const { repo, armazenamento, chamadas } = montar([item("i1"), item("i2")], {
      r2Falha: ["extratos/fam-a/i1"],
    });
    const r = await apagarArquivosAntigos(repo, armazenamento, AGORA);
    expect(chamadas.anuladas).toEqual(["fam-a/i2"]);
    expect(r).toEqual({ apagados: 1, falhas: 1 });
  });

  it("FFN-T04-CA-17: chave fora do prefixo da família não toca o R2 e conta como falha", async () => {
    const intruso: Item = { id: "i1", familiaId: "fam-a", chaveR2: "anexos/fam-a/x" };
    const outra: Item = { id: "i2", familiaId: "fam-a", chaveR2: "extratos/fam-b/i2" };
    const { repo, armazenamento, chamadas } = montar([intruso, outra]);
    const r = await apagarArquivosAntigos(repo, armazenamento, AGORA);
    expect(chamadas.apagadasR2).toEqual([]);
    expect(chamadas.anuladas).toEqual([]);
    expect(r).toEqual({ apagados: 0, falhas: 2 });
  });

  it("FFN-T04-CA-17: respeita o lote de 100 por execução", async () => {
    const muitos = Array.from({ length: 150 }, (_, n) => item(`i${n}`));
    const { repo, armazenamento, chamadas } = montar(muitos);
    const r = await apagarArquivosAntigos(repo, armazenamento, AGORA);
    expect(chamadas.limite).toBe(100);
    expect(r.apagados).toBe(100);
  });

  it.each([
    ["2026-12-31T06:00:00.000Z", "2025-11-30T06:00:00.000Z"],
    ["2027-03-31T06:00:00.000Z", "2026-02-28T06:00:00.000Z"],
    ["2028-02-29T06:00:00.000Z", "2027-01-29T06:00:00.000Z"],
  ])("FFN-T04-CA-17: dia que não existe no mês de destino fica no último dia (%s)", async (agora, esperado) => {
    const { repo, armazenamento, chamadas } = montar([]);
    await apagarArquivosAntigos(repo, armazenamento, new Date(agora));
    expect(chamadas.corte).toBe(esperado);
  });

  it("FFN-T04-CA-17: R2 apagou mas o D1 falhou conta como falha (a próxima execução retoma)", async () => {
    const { repo, armazenamento, chamadas } = montar([item("i1")], { anularFalha: true });
    const r = await apagarArquivosAntigos(repo, armazenamento, AGORA);
    expect(chamadas.apagadasR2).toEqual(["extratos/fam-a/i1"]);
    expect(r).toEqual({ apagados: 0, falhas: 1 });
  });
});
