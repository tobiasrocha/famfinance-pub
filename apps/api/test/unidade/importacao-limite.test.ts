/** FFN-T04-CA-19 — limite de importações por família (FFN-B-068). */
import { FalhaDeRegra } from "@famfinance/core";
import { describe, expect, it } from "vitest";

import { verificarLimite } from "../../src/importacao/application/verificar-limite";
import { limiteExcedido } from "../../src/importacao/domain/limite";

const ADULTO = { tipo: "membro", familiaId: "fam-a", usuarioId: "u1", papel: "adulto" } as const;
const FILHO = { tipo: "membro", familiaId: "fam-a", usuarioId: "u2", papel: "filho" } as const;
const AGORA = new Date("2026-12-20T12:00:00.000Z");

describe("FFN-T04-CA-19 — limiteExcedido", () => {
  it("FFN-T04-CA-19: 3 em andamento ou 20 em 24 h excedem; abaixo disso não", () => {
    expect(limiteExcedido({ emAndamento: 2, ultimas24h: 19 })).toBe(false);
    expect(limiteExcedido({ emAndamento: 3, ultimas24h: 3 })).toBe(true);
    expect(limiteExcedido({ emAndamento: 0, ultimas24h: 20 })).toBe(true);
  });
});

describe("FFN-T04-CA-19 — verificarLimite", () => {
  const importacoes = (contagem: { emAndamento: number; ultimas24h: number }) => {
    const chamadas: [string, string][] = [];
    return {
      chamadas,
      deps: {
        importacoes: {
          criar: () => Promise.resolve(),
          apagar: () => Promise.resolve(),
          buscar: () => Promise.resolve(undefined),
          contarRecentes: (familiaId: string, desde: string) => {
            chamadas.push([familiaId, desde]);
            return Promise.resolve(contagem);
          },
        },
      },
    };
  };

  it("FFN-T04-CA-19: acima do limite lança FalhaDeRegra limite, contando só as últimas 24 h da família", async () => {
    const { deps, chamadas } = importacoes({ emAndamento: 3, ultimas24h: 3 });
    await expect(verificarLimite(ADULTO, deps, AGORA)).rejects.toMatchObject({ codigo: "limite" });
    await expect(verificarLimite(ADULTO, deps, AGORA)).rejects.toBeInstanceOf(FalhaDeRegra);
    expect(chamadas[0]).toEqual(["fam-a", "2026-12-19T12:00:00.000Z"]);
  });

  it("FFN-T04-CA-19: dentro do limite não lança", async () => {
    const { deps } = importacoes({ emAndamento: 2, ultimas24h: 19 });
    await expect(verificarLimite(ADULTO, deps, AGORA)).resolves.toBeUndefined();
  });

  it("FFN-T04-CA-19: filho recebe sem_permissao sem consultar o banco", async () => {
    const { deps, chamadas } = importacoes({ emAndamento: 0, ultimas24h: 0 });
    await expect(verificarLimite(FILHO, deps, AGORA)).rejects.toMatchObject({ codigo: "sem_permissao" });
    expect(chamadas).toEqual([]);
  });
});
