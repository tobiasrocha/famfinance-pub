/** GET /api/v1/flags e PUT /api/v1/flags/{chave}. */
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarRepositorioFlags } from "../adapters/repositorio-flags";
import { alterarFlag } from "../application/alterar-flag";
import { listarFlags } from "../application/listar-flag";

const alteracao = z.strictObject({ ligada: z.boolean() });

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const repositorio = (c: Context<AmbienteApp>) => criarRepositorioFlags(c.env.DB as D1Database);

export function registrarRotasFlags(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/flags", async (c) =>
    c.json(await listarFlags(c.get("identidade"), repositorio(c))),
  );

  app.put("/api/v1/flags/:chave", async (c) => {
    const corpo = await lerCorpo(c, alteracao);
    if (corpo === undefined) return problema(400);
    const alterar = comAuditoria(
      { entidade: "flag", acao: "alterar" },
      criarRepositorioAuditoria(c.env.DB as D1Database),
      alterarFlag,
    );
    return c.json(
      await alterar(c.get("identidade"), c.req.param("chave"), corpo.ligada, repositorio(c)),
    );
  });
}
