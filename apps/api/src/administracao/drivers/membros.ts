/** GET/POST /api/v1/membros e PATCH /api/v1/membros/{id}. */
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarRepositorioUsuarios } from "../adapters/repositorio-usuarios";
import { alterarMembro } from "../application/alterar-papel-membro";
import { convidarMembro } from "../application/convidar-membro";
import { listarMembros } from "../application/listar-membro";

const email = z.string().trim().max(254).pipe(z.email());

const convite = z.strictObject({
  email,
  papel: z.enum(["adulto", "filho"]),
  nome: z.string().trim().min(1).max(100).optional(),
});

const alteracao = z
  .strictObject({
    email: email.optional(),
    papel: z.enum(["administrador", "adulto", "filho"]).optional(),
    ativo: z.boolean().optional(),
  })
  .refine((corpo) => Object.values(corpo).some((valor) => valor !== undefined));

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const repositorio = (c: Context<AmbienteApp>) => criarRepositorioUsuarios(c.env.DB as D1Database);
const auditoria = (c: Context<AmbienteApp>) => criarRepositorioAuditoria(c.env.DB as D1Database);

export function registrarRotasMembros(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/membros", async (c) =>
    c.json(await listarMembros(c.get("identidade"), repositorio(c))),
  );

  app.post("/api/v1/membros", async (c) => {
    const corpo = await lerCorpo(c, convite);
    if (corpo === undefined) return problema(400);
    const tipo = { entidade: "membro", acao: "convidar" };
    const convidar = comAuditoria(tipo, auditoria(c), convidarMembro);
    return c.json(await convidar(c.get("identidade"), corpo, repositorio(c)), 201);
  });

  app.patch("/api/v1/membros/:id", async (c) => {
    const corpo = await lerCorpo(c, alteracao);
    if (corpo === undefined) return problema(400);
    const tipo = { entidade: "membro", acao: "alterar" };
    const alterar = comAuditoria(tipo, auditoria(c), alterarMembro);
    return c.json(await alterar(c.get("identidade"), c.req.param("id"), corpo, repositorio(c)));
  });
}
