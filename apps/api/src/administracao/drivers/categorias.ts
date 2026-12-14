/** Rotas de /api/v1/categorias. */
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerChaveDeCriacao } from "../../_plataforma/http/idempotencia";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarRepositorioCategorias } from "../adapters/repositorio-categorias";
import { alterarCategoria, criarCategoria } from "../application/editar-categorias";
import { listarCategorias } from "../application/listar-categorias";

const nome = z.string().trim().min(1).max(60);

const nova = z.strictObject({
  nome,
  tipo: z.enum(["despesa", "receita"]),
  paiId: z.string().max(26).optional(),
});

const alteracao = z
  .strictObject({ nome: nome.optional(), arquivada: z.boolean().optional() })
  .refine((corpo) => corpo.nome !== undefined || corpo.arquivada !== undefined);

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const banco = (c: Context<AmbienteApp>) => c.env.DB as D1Database;

export function registrarRotasCategorias(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/categorias", async (c) =>
    c.json(await listarCategorias(c.get("identidade"), criarRepositorioCategorias(banco(c)))),
  );

  app.post("/api/v1/categorias", async (c) => {
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, nova);
    if (id === undefined || corpo === undefined) return problema(400);
    let status: 200 | 201 = 201;
    const criar = comAuditoria(
      { entidade: "categoria", acao: "criar" },
      criarRepositorioAuditoria(banco(c)),
      async (...args: Parameters<typeof criarCategoria>) => {
        const mudanca = await criarCategoria(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    return c.json(
      await criar(c.get("identidade"), id, corpo, criarRepositorioCategorias(banco(c))),
      status,
    );
  });

  app.patch("/api/v1/categorias/:id", async (c) => {
    const corpo = await lerCorpo(c, alteracao);
    if (corpo === undefined) return problema(400);
    const alterar = comAuditoria(
      { entidade: "categoria", acao: "alterar" },
      criarRepositorioAuditoria(banco(c)),
      alterarCategoria,
    );
    return c.json(
      await alterar(
        c.get("identidade"),
        c.req.param("id"),
        corpo,
        criarRepositorioCategorias(banco(c)),
      ),
    );
  });
}
