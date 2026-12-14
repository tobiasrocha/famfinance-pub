/**
 * FFN-06 — Worker vazio respondendo em local.
 *
 * Teste de unidade do handler Hono isolado: GET /api/v1/saude responde 200 sem
 * tocar D1, R2 nem Queues. Escrito antes da rota existir (TDD).
 */
import { describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";

describe("FFN-06 — GET /api/v1/saude", () => {
  it("responde 200 sem autenticação e sem tocar bindings de D1/R2/Queues", async () => {
    const app = criarApp();

    const resposta = await app.request("/api/v1/saude");

    expect(resposta.status).toBe(200);
    const corpo = await resposta.json();
    expect(corpo).toMatchObject({ status: "ok" });
  });

  it("não registra nenhuma outra rota além de /api/v1/saude (inventário fechado FFN-ADR-002)", async () => {
    const app = criarApp();

    const resposta = await app.request("/api/v1/rota-inexistente", {}, {});

    // FFN-05: sem JWT, nada além de /saude responde (o 404 autenticado está em
    // test/integracao/autenticacao.test.ts).
    expect(resposta.status).toBe(401);
  });
});
