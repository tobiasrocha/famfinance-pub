/** GET /api/v1/ajuda/artigos[/{slug}] e POST /api/v1/ajuda/feedback. */
import type { Hono } from "hono";
import { z } from "zod";

import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { leitorConteudo } from "../adapters/leitor-conteudo";
import { criarRepositorioFeedback } from "../adapters/repositorio-feedback";
import { listarArtigos } from "../application/listar-artigos";
import { obterArtigo } from "../application/obter-artigo";
import { registrarFeedback } from "../application/registrar-feedback";

const busca = z.string().trim().max(100);

const feedback = z.strictObject({
  slug: z.string().max(100),
  ajudou: z.boolean(),
  comentario: z.string().trim().max(500).optional(),
});

export function registrarRotasAjuda(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/ajuda/artigos", (c) => {
    const q = busca.safeParse(c.req.query("q") ?? "");
    if (!q.success) return problema(400);
    return c.json(listarArtigos(c.get("identidade"), q.data, leitorConteudo));
  });

  // O slug pode ter barra (`filho/guia`).
  app.get("/api/v1/ajuda/artigos/:slug{.+}", (c) => {
    const artigo = obterArtigo(c.get("identidade"), c.req.param("slug"), leitorConteudo);
    return artigo === undefined ? problema(404) : c.json(artigo);
  });

  app.post("/api/v1/ajuda/feedback", async (c) => {
    const corpo = await lerCorpo(c, feedback);
    if (corpo === undefined) return problema(400);
    // O middleware de autenticação já exigiu o binding para resolver a identidade.
    const repositorio = criarRepositorioFeedback(c.env.DB as D1Database);
    const gravado = await registrarFeedback(
      c.get("identidade"),
      corpo,
      leitorConteudo,
      repositorio,
    );
    return gravado ? c.body(null, 204) : problema(404);
  });
}
