/**
 * GET /api/v1/eu. A validação do JWT é
 * coberta em autenticacao.test.ts; aqui a identidade vem do usuário simulado.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let encerrar: () => Promise<void>;

async function consultarEu(email: string): Promise<{ status: number; corpo: unknown }> {
  const resposta = await criarApp().request(
    "/api/v1/eu",
    {},
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: email, DB: db },
  );
  return { status: resposta.status, corpo: await resposta.json() };
}

async function definirFlag(familiaId: string, chave: string, ligada: 0 | 1): Promise<void> {
  await db
    .prepare("INSERT INTO feature_flags VALUES (?1, ?2, ?3, '2026-01-01')")
    .bind(familiaId, chave, ligada)
    .run();
}

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM solicitacoes_acesso",
      "DELETE FROM feature_flags",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')",
      "INSERT INTO usuarios VALUES ('u-a', 'fam-a', 'Ana', 'ana@example.com', 'adulto', 1, '2026-01-01')",
      "INSERT INTO usuarios VALUES ('u-f', 'fam-a', 'Filho', 'filho@example.com', 'filho', 1, '2026-01-01')",
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T10-CA-08 — GET /api/v1/eu", () => {
  it.each([
    ["ana@example.com", "u-a", "adulto"],
    ["filho@example.com", "u-f", "filho"],
  ])("FFN-T10-CA-08: %s entra com o próprio papel", async (email, usuarioId, papel) => {
    const { status, corpo } = await consultarEu(email);

    expect(status).toBe(200);
    expect(corpo).toEqual({
      usuarioId,
      papel,
      familiaId: "fam-a",
      flags: ["help_center_enabled"],
    });
  });

  it("FFN-T10-CA-08: sem cadastro recebe só semCadastro, sem e-mail nem flags", async () => {
    await definirFlag("fam-a", "sugestoes_enabled", 1);

    const { status, corpo } = await consultarEu("estranho@example.com");

    expect(status).toBe(200);
    expect(corpo).toEqual({ semCadastro: true });
  });

  it("FFN-RF-030: a flag gravada prevalece sobre o padrão", async () => {
    await definirFlag("fam-a", "help_center_enabled", 0);
    await definirFlag("fam-a", "sugestoes_enabled", 1);

    const { corpo } = await consultarEu("ana@example.com");

    expect(corpo).toMatchObject({ flags: ["sugestoes_enabled"] });
  });

  it("FFN-ADR-007: flags de outra família não vazam", async () => {
    await definirFlag("fam-b", "help_center_enabled", 0);
    await definirFlag("fam-b", "sugestoes_enabled", 1);

    const { corpo } = await consultarEu("ana@example.com");

    expect(corpo).toMatchObject({ flags: ["help_center_enabled"] });
  });

  describe("FFN-T13-CA-01 e CA-04 — status do próprio pedido de acesso", () => {
    const FUTURO = "2999-01-01T00:00:00.000Z";
    const PASSADO = "2020-01-01T00:00:00.000Z";

    async function pedido(
      id: string,
      email: string,
      status: string,
      criadoEm: string,
      expiraEm: string,
    ): Promise<void> {
      const papel = status === "aprovada" ? "'adulto'" : "NULL";
      await db
        .prepare(
          `INSERT INTO solicitacoes_acesso (id, familia_id, email, nome, status, papel_concedido, criado_em, expira_em)
           VALUES (?1, 'fam-a', ?2, 'Fulano Secreto', ?3, ${papel}, ?4, ?5)`,
        )
        .bind(id, email, status, criadoEm, expiraEm)
        .run();
    }

    it("FFN-T13-CA-01: quem nunca pediu não recebe solicitacao", async () => {
      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toEqual({ semCadastro: true });
    });

    it("FFN-T13-CA-01: pedido pendente aparece com datas e sem dados pessoais", async () => {
      await pedido("s1", "novo@example.com", "pendente", "2026-12-01T00:00:00.000Z", FUTURO);

      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toEqual({
        semCadastro: true,
        solicitacao: { status: "pendente", criadoEm: "2026-12-01T00:00:00.000Z", expiraEm: FUTURO },
      });
      expect(JSON.stringify(corpo)).not.toMatch(/novo@example|Fulano|papel/);
    });

    it("FFN-T13-CA-04: pedido rejeitado aparece como rejeitada", async () => {
      await pedido("s1", "novo@example.com", "rejeitada", "2026-12-01T00:00:00.000Z", FUTURO);

      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toMatchObject({ solicitacao: { status: "rejeitada" } });
    });

    it("FFN-T13-CA-04: pedido expirado aparece como expirada", async () => {
      await pedido("s1", "novo@example.com", "expirada", "2019-12-01T00:00:00.000Z", PASSADO);

      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toMatchObject({ solicitacao: { status: "expirada" } });
    });

    it("FFN-T13-CA-04: pendente vencido aparece como expirada e é expirado na consulta", async () => {
      await pedido("s1", "novo@example.com", "pendente", "2019-12-01T00:00:00.000Z", PASSADO);

      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toMatchObject({ solicitacao: { status: "expirada", expiraEm: PASSADO } });
      const linha = await db
        .prepare("SELECT status FROM solicitacoes_acesso WHERE id = 's1'")
        .first<{ status: string }>();
      expect(linha?.status).toBe("expirada");
    });

    it("FFN-T13-CA-04: devolve o pedido mais recente", async () => {
      await pedido("s1", "novo@example.com", "rejeitada", "2026-11-01T00:00:00.000Z", FUTURO);
      await pedido("s2", "novo@example.com", "pendente", "2026-12-01T00:00:00.000Z", FUTURO);

      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toMatchObject({ solicitacao: { status: "pendente" } });
    });

    it("FFN-T13-CA-01: pedido aprovado não aparece", async () => {
      await pedido("s1", "novo@example.com", "aprovada", "2026-12-01T00:00:00.000Z", FUTURO);

      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toEqual({ semCadastro: true });
    });

    it("FFN-T13-CA-01: pedido de outro e-mail nunca aparece", async () => {
      await pedido("s1", "outro@example.com", "pendente", "2026-12-01T00:00:00.000Z", FUTURO);

      const { corpo } = await consultarEu("novo@example.com");

      expect(corpo).toEqual({ semCadastro: true });
    });

    it("FFN-T10-CA-08: membro ativo não recebe solicitacao", async () => {
      await pedido("s1", "ana@example.com", "pendente", "2026-12-01T00:00:00.000Z", FUTURO);

      const { corpo } = await consultarEu("ana@example.com");

      expect(corpo).not.toHaveProperty("solicitacao");
      expect(corpo).toHaveProperty("usuarioId", "u-a");
    });

    it("FFN-T13-CA-04: membro desativado cai em sem cadastro e vê o pedido", async () => {
      await db
        .prepare(
          "INSERT INTO usuarios VALUES ('u-d', 'fam-a', 'Duda', 'duda@example.com', 'adulto', 0, '2026-01-01')",
        )
        .run();
      await pedido("s1", "duda@example.com", "pendente", "2026-12-01T00:00:00.000Z", FUTURO);

      const { corpo } = await consultarEu("duda@example.com");

      expect(corpo).toMatchObject({ semCadastro: true, solicitacao: { status: "pendente" } });
    });
  });
});
