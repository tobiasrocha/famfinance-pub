/** FFN-T04-CA-10 e CA-12 — o arquivo não fica órfão no R2 quando o registro falha (FFN-B-062). */
import { describe, expect, it } from "vitest";

import { receberImportacao } from "../../src/importacao/application/receber-importacao";

const ADULTO = { tipo: "membro", familiaId: "fam-a", usuarioId: "u1", papel: "adulto" } as const;
const OFX = new TextEncoder().encode("<OFX><STMTTRN>");

function dependencias(falhar: boolean, apagarFalha = false, filaFalha = false) {
  const guardados: string[] = [];
  const registros: string[] = [];
  const mensagens: unknown[] = [];
  return {
    guardados,
    registros,
    mensagens,
    deps: {
      contas: { buscar: () => Promise.resolve({ arquivada: false }) },
      arquivos: {
        guardar: (chave: string) => Promise.resolve(void guardados.push(chave)),
        apagar: (chave: string) =>
          apagarFalha
            ? Promise.reject(new Error("R2 fora do ar"))
            : Promise.resolve(void guardados.splice(guardados.indexOf(chave), 1)),
      },
      fila: {
        enfileirar: (mensagem: unknown) =>
          filaFalha ? Promise.reject(new Error("fila fora do ar")) : Promise.resolve(void mensagens.push(mensagem)),
      },
      importacoes: {
        criar: (_f: string, nova: { id: string }) =>
          falhar ? Promise.reject(new Error("D1 fora do ar")) : Promise.resolve(void registros.push(nova.id)),
        apagar: (_f: string, id: string) => Promise.resolve(void registros.splice(registros.indexOf(id), 1)),
        buscar: () => Promise.resolve(undefined),
        contarRecentes: () => Promise.resolve({ emAndamento: 0, ultimas24h: 0 }),
      },
    },
  };
}

describe("FFN-T04-CA-10 — receberImportacao", () => {
  it("FFN-T04-CA-10: falha no registro apaga o arquivo do R2 e repete o erro", async () => {
    const { deps, guardados } = dependencias(true);
    await expect(
      receberImportacao(
        ADULTO,
        { contaId: "c1", banco: "caixa", formato: "ofx", conteudo: OFX },
        deps,
      ),
    ).rejects.toThrow("D1 fora do ar");
    expect(guardados).toEqual([]);
  });

  it("FFN-T04-CA-10: se o R2 também falhar ao apagar, o erro original do registro é o que sobe", async () => {
    const { deps } = dependencias(true, true);
    await expect(
      receberImportacao(
        ADULTO,
        { contaId: "c1", banco: "caixa", formato: "ofx", conteudo: OFX },
        deps,
      ),
    ).rejects.toThrow("D1 fora do ar");
  });

  it("FFN-T04-CA-10: com sucesso o arquivo fica em extratos/<familia>/<id>", async () => {
    const { deps, guardados } = dependencias(false);
    const { depois } = await receberImportacao(
      ADULTO,
      { contaId: "c1", banco: "caixa", formato: "ofx", conteudo: OFX },
      deps,
    );
    expect(guardados).toEqual([`extratos/fam-a/${depois.id}`]);
  });
});

describe("FFN-T04-CA-20 — enfileirar ao receber (FFN-B-066)", () => {
  it("FFN-T04-CA-20: enfileira só o id da importação e o da família", async () => {
    const { deps, mensagens } = dependencias(false);
    const { depois } = await receberImportacao(
      ADULTO,
      { contaId: "c1", banco: "caixa", formato: "ofx", conteudo: OFX },
      deps,
    );
    expect(mensagens).toEqual([{ importacaoId: depois.id, familiaId: "fam-a" }]);
  });

  it("FFN-T04-CA-20: fila indisponível desfaz o arquivo e o registro, e o erro sobe", async () => {
    const { deps, guardados, registros } = dependencias(false, false, true);
    await expect(
      receberImportacao(
        ADULTO,
        { contaId: "c1", banco: "caixa", formato: "ofx", conteudo: OFX },
        deps,
      ),
    ).rejects.toThrow("fila fora do ar");
    expect(guardados).toEqual([]);
    expect(registros).toEqual([]);
  });
});
