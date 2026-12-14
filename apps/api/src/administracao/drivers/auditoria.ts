/** GET /api/v1/auditoria. */
import type { Hono } from "hono";

import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { consultarAuditoria } from "../application/consultar-auditoria";

export function registrarRotaAuditoria(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/auditoria", async (c) => {
    // O middleware de autenticação já exigiu o binding para resolver a identidade.
    const auditoria = criarRepositorioAuditoria(c.env.DB as D1Database);
    return c.json(await consultarAuditoria(c.get("identidade"), auditoria));
  });
}
