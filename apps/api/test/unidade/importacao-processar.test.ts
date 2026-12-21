/** FFN-T04-CA-15 e CA-16 — processar a importação com fakes (FFN-B-066). */
import { describe, expect, it } from "vitest";

import { processarImportacao } from "../../src/importacao/application/processar-importacao";
import type { LinhaImportada } from "../../src/importacao/domain/importacao";
import type { ErroDeLinha } from "../../src/importacao/index";

const MENSAGEM = { importacaoId: "imp-1", familiaId: "fam-a" };
const OFX = new TextEncoder().encode(
  "<OFX><STMTTRN><DTPOSTED>20260302000000<TRNAMT>-10.00<FITID>1<MEMO>PADARIA</STMTTRN></OFX>",
);

function fakes(opcoes: { reivindicada?: boolean; chaveR2?: string; arquivo?: Uint8Array | null } = {}) {
  const { reivindicada = true, chaveR2 = "extratos/fam-a/imp-1", arquivo = OFX } = opcoes;
  const chamadas: string[] = [];
  let erros: ErroDeLinha[] = [];
  let gravadas: LinhaImportada[] = [];
  let total = -1;
  return {
    chamadas,
    erros: () => erros,
    gravadas: () => gravadas,
    total: () => total,
    deps: {
      importacoes: {
        reivindicar: () => {
          chamadas.push("reivindicar");
          return Promise.resolve(reivindicada ? { contaId: "c1", formato: "ofx" as const, chaveR2 } : undefined);
        },
        gravarTransacoes: (_f: string, _i: string, _c: string, linhas: LinhaImportada[]) => {
          chamadas.push("gravar");
          gravadas = linhas;
          return Promise.resolve();
        },
        concluir: (_f: string, _i: string, t: number) => {
          chamadas.push("concluir");
          total = t;
          return Promise.resolve();
        },
        marcarErro: (_f: string, _i: string, e: ErroDeLinha[]) => {
          chamadas.push("erro");
          erros = e;
          return Promise.resolve();
        },
      },
      arquivos: {
        ler: () => {
          chamadas.push("ler");
          return Promise.resolve(arquivo);
        },
      },
    },
  };
}

describe("FFN-T04-CA-15 — falha de leitura", () => {
  it("FFN-T04-CA-15: arquivo ilegível marca erro só com linha e motivo e não grava transação", async () => {
    const f = fakes({ arquivo: new TextEncoder().encode("isto não é um extrato com CPF 123.456.789-09") });
    expect(await processarImportacao(MENSAGEM, f.deps)).toBe("erro");
    expect(f.chamadas).toEqual(["reivindicar", "ler", "erro"]);
    expect(f.erros().length).toBeGreaterThan(0);
    expect(JSON.stringify(f.erros())).not.toContain("123.456");
    expect(Object.keys(f.erros()[0] ?? {}).sort()).toEqual(["linha", "motivo"]);
  });

  it("FFN-T04-CA-15: arquivo ausente no R2 marca erro com motivo fixo", async () => {
    const f = fakes({ arquivo: null });
    expect(await processarImportacao(MENSAGEM, f.deps)).toBe("erro");
    expect(f.chamadas).toEqual(["reivindicar", "ler", "erro"]);
    expect(f.erros()).toEqual([{ linha: 0, motivo: "Arquivo não encontrado." }]);
  });

  it("FFN-T04-CA-15: chave fora de extratos/<familia>/ marca erro sem ler o arquivo", async () => {
    const f = fakes({ chaveR2: "extratos/fam-b/imp-1" });
    expect(await processarImportacao(MENSAGEM, f.deps)).toBe("erro");
    expect(f.chamadas).toEqual(["reivindicar", "erro"]);
  });
});

describe("FFN-T04-CA-16 — mensagem repetida", () => {
  it("FFN-T04-CA-16: importação já concluída, com erro ou de outra família é ignorada sem ler nada", async () => {
    const f = fakes({ reivindicada: false });
    expect(await processarImportacao(MENSAGEM, f.deps)).toBe("ignorada");
    expect(f.chamadas).toEqual(["reivindicar"]);
  });
});

describe("FFN-T04-CA-01 — processar", () => {
  it("FFN-T04-CA-01: arquivo válido grava as linhas com a chave de duplicidade e conclui com o total", async () => {
    const f = fakes();
    expect(await processarImportacao(MENSAGEM, f.deps)).toBe("concluida");
    expect(f.chamadas).toEqual(["reivindicar", "ler", "gravar", "concluir"]);
    expect(f.gravadas()).toHaveLength(1);
    expect(f.gravadas()[0]?.chave).toMatch(/^[0-9a-f]{64}$/);
    expect(f.total()).toBe(1);
  });
});
