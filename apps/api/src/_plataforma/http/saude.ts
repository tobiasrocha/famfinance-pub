/**
 * GET /api/v1/saude — verificação de saúde pública.
 *
 * Única rota sem exigência de JWT do Cloudflare Access.
 * Não lê D1, R2 nem Queues: só confirma que o Worker está respondendo
 * (usada também pelo smoke test do CD em T-001.15).
 */
import type { Hono } from "hono";

import type { AmbienteApp } from "./app";

export function registrarRotaSaude(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/saude", (c) => c.json({ status: "ok" }, 200));
}
