/** GET /api/v1/eu. */
import type { Hono } from "hono";

import type { AmbienteApp } from "../../_plataforma/http/app";
import { criarRepositorioFlags } from "../adapters/repositorio-flags";
import { criarRepositorioSolicitacoesAcesso } from "../adapters/repositorio-solicitacoes-acesso";
import { consultarEu } from "../application/consultar-eu";

export function registrarRotaEu(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/eu", async (c) => {
    // O middleware de autenticação já exigiu o binding para resolver a identidade.
    const flags = criarRepositorioFlags(c.env.DB as D1Database);
    const solicitacoes = criarRepositorioSolicitacoesAcesso(c.env.DB as D1Database);
    return c.json(await consultarEu(c.get("identidade"), new Date(), flags, solicitacoes));
  });
}
