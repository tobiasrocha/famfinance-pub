/** FFN-RF-034 / FFN-T13 — pedir acesso. */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";
const ANA = "ana@example.com";
const AGORA = new Date("2026-12-07T12:00:00.000Z");

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(como: string, corpo: unknown = {}, contentType = "application/json") {
  return criarApp().request(
    "/api/v1/acesso/solicitacoes",
    { method: "POST", headers: { "content-type": contentType }, body: JSON.stringify(corpo) },
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );
}

const depois = (horas: number) =>
  vi.setSystemTime(new Date(AGORA.getTime() + horas * 60 * 60 * 1000));

const solicitacoes = async () =>
  (await db.prepare("SELECT * FROM solicitacoes_acesso ORDER BY criado_em, id").all()).results;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  // Só o relógio é falso: timers reais continuam servindo o D1.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  await db.batch(
    [
      "DELETE FROM solicitacoes_acesso",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      `INSERT INTO usuarios VALUES ('u-admin', 'fam-a', 'Admin', '${ADMIN}', 'administrador', 1, '2026-01-01')`,
    ].map((sql) => db.prepare(sql)),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe("FFN-T13-CA-01 — primeiro acesso gera solicitação", () => {
  it("FFN-T13-CA-01: cria um pedido pendente, válido por 7 dias", async () => {
    const resposta = await pedir("Ana@Example.com");

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({
      status: "pendente",
      criadoEm: "2026-12-07T12:00:00.000Z",
      expiraEm: "2026-12-14T12:00:00.000Z",
    });
    expect(await solicitacoes()).toMatchObject([
      {
        familia_id: "fam-a",
        email: ANA,
        status: "pendente",
        papel_concedido: null,
        decidido_por: null,
        expira_em: "2026-12-14T12:00:00.000Z",
      },
    ]);
  });

  it("FFN-T13-CA-02: com o pedido pendente, as rotas de dados seguem 403", async () => {
    await pedir(ANA);

    for (const caminho of ["/api/v1/membros", "/api/v1/auditoria", "/api/v1/ajuda/artigos"]) {
      const resposta = await criarApp().request(
        caminho,
        {},
        { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ANA, DB: db },
      );
      expect(resposta.status).toBe(403);
    }
  });

  it("FFN-RF-034: quem já é membro recebe 403", async () => {
    expect((await pedir(ADMIN)).status).toBe(403);
    expect(await solicitacoes()).toEqual([]);
  });

  it("FFN-RF-034: sem família criada, responde 422", async () => {
    await db.batch(["DELETE FROM usuarios", "DELETE FROM familias"].map((s) => db.prepare(s)));

    expect((await pedir(ANA)).status).toBe(422);
  });

  it.each([
    ["campo desconhecido", { email: "outro@example.com" }, "application/json"],
    ["formulário de outro site (CSRF)", {}, "text/plain"],
  ])("FFN-07: %s responde 400 sem gravar", async (_caso, corpo, tipo) => {
    expect((await pedir(ANA, corpo, tipo)).status).toBe(400);
    expect(await solicitacoes()).toEqual([]);
  });
});

describe("FFN-T13-CA-03 — pedido repetido e limite", () => {
  it("FFN-T13-CA-03: com um pendente, o segundo responde 409", async () => {
    await pedir(ANA);
    depois(48);

    expect((await pedir(ANA)).status).toBe(409);
    expect(await solicitacoes()).toHaveLength(1);
  });

  it("FFN-T13-CA-03: um pedido por dia, mesmo depois de rejeitado", async () => {
    await pedir(ANA);
    await db.prepare("UPDATE solicitacoes_acesso SET status = 'rejeitada'").run();

    depois(23);
    expect((await pedir(ANA)).status).toBe(429);
    depois(24);
    expect((await pedir(ANA)).status).toBe(201);
    expect(await solicitacoes()).toHaveLength(2);
  });

  it("FFN-T13-CA-03: no máximo 10 pendentes, mesmo em pedidos simultâneos", async () => {
    const respostas = await Promise.all(
      Array.from({ length: 12 }, (_, i) => pedir(`pessoa${i}@example.com`)),
    );

    const status = respostas.map((resposta) => resposta.status).sort();
    expect(status).toEqual([...Array<number>(10).fill(201), 429, 429]);
    expect(await solicitacoes()).toHaveLength(10);
  });
});

describe("FFN-T13-CA-04 — expiração", () => {
  it("FFN-T13-CA-04: depois de 7 dias o pedido expira e dá para pedir de novo", async () => {
    await pedir(ANA);
    depois(7 * 24);

    expect((await pedir(ANA)).status).toBe(201);
    expect((await solicitacoes()).map((s) => s.status)).toEqual(["expirada", "pendente"]);
  });

  it("FFN-T13-CA-04: pedidos vencidos não contam no limite de 10", async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => pedir(`pessoa${i}@example.com`)));
    depois(7 * 24);

    expect((await pedir(ANA)).status).toBe(201);
  });
});
