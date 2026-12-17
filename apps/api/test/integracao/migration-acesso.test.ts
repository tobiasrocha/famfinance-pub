/** FFN-04 / FFN-RF-034 — migration 0002_acesso.sql. */
import type { D1Database } from "@cloudflare/workers-types";
import { getTableColumns } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { solicitacoesAcesso } from "../../drizzle/schema";
import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let encerrar: () => Promise<void>;

function inserir(id: string, valores: Partial<Record<string, string | null>> = {}) {
  const linha = {
    id,
    familia_id: "fam-a",
    email: "ana@example.com",
    nome: null,
    status: "pendente",
    papel_concedido: null,
    decidido_por: null,
    decidido_em: null,
    criado_em: "2026-12-07T00:00:00.000Z",
    expira_em: "2026-12-14T00:00:00.000Z",
    ...valores,
  };
  const colunas = Object.keys(linha);
  return db
    .prepare(
      `INSERT INTO solicitacoes_acesso (${colunas.join()}) VALUES (${colunas.map(() => "?").join()})`,
    )
    .bind(...Object.values(linha))
    .run();
}

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  await db.prepare("DELETE FROM solicitacoes_acesso").run();
});

describe("FFN-04 — solicitacoes_acesso", () => {
  it("FFN-04: colunas batem com o schema Drizzle", async () => {
    await inserir("s1");
    const linha = await db.prepare("SELECT * FROM solicitacoes_acesso").first();

    expect(Object.keys(linha ?? {}).sort()).toEqual(
      Object.values(getTableColumns(solicitacoesAcesso))
        .map((coluna) => coluna.name)
        .sort(),
    );
  });

  it("FFN-T13-CA-03: só uma pendente por família e e-mail", async () => {
    await inserir("s1");

    await expect(inserir("s2")).rejects.toThrow(/UNIQUE/);
    await expect(inserir("s3", { familia_id: "fam-b" })).resolves.toBeDefined();
    await expect(inserir("s4", { email: "bia@example.com" })).resolves.toBeDefined();
  });

  it("FFN-T13-CA-04: pedido encerrado permite pedir de novo", async () => {
    await inserir("s1", { status: "rejeitada" });
    await inserir("s2", { status: "expirada" });

    await expect(inserir("s3")).resolves.toBeDefined();
  });

  it.each([
    ["status", { status: "outro" }],
    ["papel administrador", { papel_concedido: "administrador" }],
  ])("FFN-04: CHECK recusa %s", async (_caso, valores) => {
    await expect(inserir("s1", valores)).rejects.toThrow(/CHECK/);
  });
});
