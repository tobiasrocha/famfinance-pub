/**
 * FFN-RF-031 / FFN-22-CA-01 — API da Central de Ajuda. Usa os artigos reais de `content/ajuda/`.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";

import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADMIN = "admin@example.com";
const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";

const COMUNS = [
  "comum/acessibilidade",
  "comum/primeiros-passos",
  "comum/privacidade-e-dados",
  "glossario",
  "index",
];
const DO_ADULTO = [
  "adulto/enviar-pdf-conta",
  "adulto/faq",
  "adulto/guia",
  "adulto/importar-e-conciliar",
  "adulto/lancar-despesa",
  "adulto/orcamento-e-metas",
];

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(como: string, caminho: string, corpo?: unknown): Promise<Response> {
  const init: RequestInit =
    corpo === undefined
      ? {}
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(corpo),
        };
  return criarApp().request(caminho, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

async function slugs(como: string, consulta = ""): Promise<string[]> {
  const resposta = await pedir(como, `/api/v1/ajuda/artigos${consulta}`);
  expect(resposta.status).toBe(200);
  return ((await resposta.json()) as { slug: string }[]).map((artigo) => artigo.slug).sort();
}

const feedbacks = async () => (await db.prepare("SELECT * FROM feedback_ajuda").all()).results;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', 'Nome ${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM feedback_ajuda",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-admin", ADMIN, "administrador"),
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-22-CA-01 — papel vê só os próprios guias", () => {
  it("FFN-22-CA-01: filho vê o guia e a FAQ de filho e os comuns", async () => {
    expect(await slugs(FILHO)).toEqual([...COMUNS, "filho/faq", "filho/guia"].sort());
  });

  it("FFN-T11-CA-01: adulto não vê os artigos do administrador", async () => {
    expect(await slugs(ADULTO)).toEqual([...COMUNS, ...DO_ADULTO].sort());
  });

  it("FFN-RF-031: administrador vê os próprios e os do adulto", async () => {
    expect(await slugs(ADMIN)).toEqual(
      [...COMUNS, ...DO_ADULTO, "administrador/faq", "administrador/guia"].sort(),
    );
  });

  it("FFN-22: todo artigo de content/ajuda está embutido no Worker", async () => {
    const pasta = join(__dirname, "../../../../content/ajuda");
    const noDisco = readdirSync(pasta, { recursive: true, encoding: "utf-8" })
      .filter((arquivo) => arquivo.endsWith(".md"))
      .map((arquivo) => arquivo.replaceAll("\\", "/").slice(0, -3));
    const visiveis = [await slugs(ADMIN), await slugs(FILHO)].flat();

    expect([...new Set(visiveis)].sort()).toEqual(noDisco.sort());
  });

  it("FFN-RF-031: abre um artigo permitido, sem o front matter", async () => {
    const resposta = await pedir(FILHO, "/api/v1/ajuda/artigos/filho/guia");

    expect(resposta.status).toBe(200);
    const artigo = (await resposta.json()) as { conteudo: string; atualizadoEm: string };
    expect(artigo).toMatchObject({
      slug: "filho/guia",
      titulo: "Guia do filho",
      papeis: ["filho"],
      telas: ["FFN-T09"],
    });
    expect(artigo.atualizadoEm).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(artigo.conteudo.startsWith("# Guia do filho")).toBe(true);
  });

  it.each(["administrador/guia", "adulto/faq", "nao-existe", "..%2F..%2Fpackage"])(
    "FFN-22-CA-01: filho recebe 404 em %s",
    async (slug) => {
      const resposta = await pedir(FILHO, `/api/v1/ajuda/artigos/${slug}`);

      expect(resposta.status).toBe(404);
      expect(resposta.headers.get("content-type")).toContain("application/problem+json");
    },
  );
});

describe("FFN-T11-CA-02 — busca respeita o papel", () => {
  it("FFN-T11-CA-02: filho que busca 'exportar dados' não recebe artigos de outros", async () => {
    const doAdmin = await slugs(ADMIN, "?q=exportar%20dados");
    const doFilho = await slugs(FILHO, "?q=exportar%20dados");

    expect(doAdmin).toContain("administrador/guia");
    expect(doFilho.every((slug) => COMUNS.includes(slug) || slug.startsWith("filho/"))).toBe(true);
  });

  it("FFN-RF-031: busca ignora acentos e maiúsculas", async () => {
    expect(await slugs(ADULTO, "?q=CONCILIACAO")).toContain("glossario");
  });

  it("FFN-RF-031: sem resultado devolve lista vazia", async () => {
    expect(await slugs(ADULTO, "?q=xyzzy")).toEqual([]);
  });

  it("FFN-07: busca longa demais responde 400", async () => {
    const resposta = await pedir(ADULTO, `/api/v1/ajuda/artigos?q=${"a".repeat(101)}`);

    expect(resposta.status).toBe(400);
  });
});

describe('FFN-RF-031 — "Isso ajudou?"', () => {
  it("FFN-RF-031: grava artigo, papel e comentário, sem identificar a pessoa", async () => {
    const resposta = await pedir(FILHO, "/api/v1/ajuda/feedback", {
      slug: "filho/guia",
      ajudou: false,
      comentario: "  Faltou um exemplo  ",
    });

    expect(resposta.status).toBe(204);
    const [linha, ...resto] = await feedbacks();
    expect(resto).toEqual([]);
    expect(linha).toEqual({
      id: linha?.id,
      familia_id: "fam-a",
      artigo_slug: "filho/guia",
      papel: "filho",
      ajudou: 0,
      comentario: "Faltou um exemplo",
      em: linha?.em,
    });
  });

  it("FFN-RF-031: sem comentário grava nulo", async () => {
    await pedir(ADULTO, "/api/v1/ajuda/feedback", { slug: "index", ajudou: true });

    expect(await feedbacks()).toMatchObject([{ ajudou: 1, comentario: null }]);
  });

  it("FFN-22-CA-01: feedback sobre artigo de outro papel responde 404", async () => {
    const resposta = await pedir(FILHO, "/api/v1/ajuda/feedback", {
      slug: "administrador/guia",
      ajudou: true,
    });

    expect(resposta.status).toBe(404);
    expect(await feedbacks()).toEqual([]);
  });

  it.each([
    { slug: "index" },
    { slug: "index", ajudou: "sim" },
    { slug: "index", ajudou: true, comentario: "a".repeat(501) },
    { slug: "index", ajudou: true, usuarioId: "u-filho" },
  ])("FFN-07: corpo inválido (%j) responde 400", async (corpo) => {
    const resposta = await pedir(FILHO, "/api/v1/ajuda/feedback", corpo);

    expect(resposta.status).toBe(400);
    expect(await feedbacks()).toEqual([]);
  });

  it("FFN-ADR-005: quem não é membro recebe 403", async () => {
    expect((await pedir("fora@example.com", "/api/v1/ajuda/artigos")).status).toBe(403);
  });
});
