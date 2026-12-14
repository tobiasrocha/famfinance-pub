/** GET /api/v1/painel. */
import type { Hono } from "hono";
import { z } from "zod";

import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { criarSaldoDasContas } from "../../contas/index";
import { criarResumoLancamentos } from "../../lancamentos/index";
import { consultarPainel } from "../application/consultar-painel";

const consulta = z.strictObject({
  mes: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});

export function registrarRotaPainel(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/painel", async (c) => {
    const filtro = consulta.safeParse(c.req.query()).data;
    if (filtro === undefined) return problema(400);
    // O middleware de autenticação já exigiu o binding para resolver a identidade.
    const d1 = c.env.DB as D1Database;
    return c.json(
      await consultarPainel(
        c.get("identidade"),
        filtro.mes,
        criarSaldoDasContas(d1),
        criarResumoLancamentos(d1),
      ),
    );
  });
}
