/** FFN-RF-025 — categorias padrão. */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";

interface Categoria {
  id: string;
  nome: string;
  tipo: "despesa" | "receita";
  paiId: string | null;
  arquivadaEm: string | null;
}

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(como = ADULTO) {
  return criarApp().request(
    "/api/v1/categorias",
    {},
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: como, DB: db },
  );
}

const listar = async () => (await (await pedir()).json()) as Categoria[];
const total = async () =>
  (await db.prepare("SELECT COUNT(*) AS n FROM categorias").first<{ n: number }>())?.n;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM categorias",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-RF-025 — categorias padrão", () => {
  it("FFN-RF-025: família sem categorias recebe a lista padrão", async () => {
    const categorias = await listar();

    expect(categorias).toHaveLength(35);
    const maes = categorias.filter((c) => c.paiId === null);
    expect(maes.filter((c) => c.tipo === "despesa")).toHaveLength(10);
    expect(maes.filter((c) => c.tipo === "receita").map((c) => c.nome)).toEqual(
      ["Outras receitas", "Reembolsos", "Rendimentos", "Renda extra", "Salário"].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    );
    expect(categorias.every((c) => c.arquivadaEm === null)).toBe(true);
  });

  it("FFN-RF-025: dois níveis, e a filha tem o tipo da mãe", async () => {
    const categorias = await listar();
    const porId = new Map(categorias.map((c) => [c.id, c]));
    const filhas = categorias.filter((c) => c.paiId !== null);

    expect(filhas).toHaveLength(20);
    for (const filha of filhas) {
      const mae = porId.get(filha.paiId ?? "");
      expect(mae).toMatchObject({ paiId: null, tipo: filha.tipo });
    }
    const mercado = categorias.find((c) => c.nome === "Mercado");
    expect(porId.get(mercado?.paiId ?? "")?.nome).toBe("Alimentação");
  });

  it("FFN-RF-025: ordem alfabética em português", async () => {
    const nomes = (await listar()).map((c) => c.nome);

    expect(nomes).toEqual([...nomes].sort((a, b) => a.localeCompare(b, "pt-BR")));
    expect(nomes.indexOf("Água")).toBeLessThan(nomes.indexOf("Combustível"));
  });

  it("FFN-RF-025: listagens simultâneas criam a lista uma única vez", async () => {
    const respostas = await Promise.all([pedir(), pedir(), pedir(), pedir()]);

    expect(respostas.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await total()).toBe(35);
    expect(await listar()).toHaveLength(35);
  });

  it("FFN-RF-025: quem já tem categorias não recebe as padrão de novo", async () => {
    await db
      .prepare(
        "INSERT INTO categorias (id, familia_id, nome, tipo, arquivado_em) VALUES (?,?,?,?,?)",
      )
      .bind("c1", "fam-a", "Só esta", "despesa", "2026-01-01")
      .run();

    expect(await listar()).toEqual([
      { id: "c1", nome: "Só esta", tipo: "despesa", paiId: null, arquivadaEm: "2026-01-01" },
    ]);
  });

  it("FFN-T09-CA-02: filho recebe 403 e nada é criado", async () => {
    expect((await pedir(FILHO)).status).toBe(403);
    expect(await total()).toBe(0);
  });
});
