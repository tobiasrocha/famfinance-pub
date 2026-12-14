/** GET/POST /api/v1/acesso/solicitacoes e POST .../{id}/decisao. */
import type { Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { exigirAdministrador } from "../../_plataforma/auth/identidade";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarRepositorioSolicitacoesAcesso } from "../adapters/repositorio-solicitacoes-acesso";
import { criarSolicitacaoAcesso } from "../application/criar-solicitacao-acesso";
import { decidirSolicitacaoAcesso } from "../application/decidir-solicitacao-acesso";
import { listarSolicitacoesAcesso } from "../application/listar-solicitacoes-acesso";
import type { Solicitacao } from "../domain/solicitacao-acesso";

// O e-mail vem do JWT; o corpo vazio em JSON existe para barrar CSRF.
const pedido = z.strictObject({});

// Papel só ao autorizar, e nunca administrador (FFN-T10-CA-14).
const decisao = z.discriminatedUnion("decisao", [
  z.strictObject({ decisao: z.literal("rejeitar") }),
  z.strictObject({ decisao: z.literal("autorizar"), papel: z.enum(["adulto", "filho"]) }),
]);

export function registrarRotasAcesso(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/acesso/solicitacoes", async (c) => {
    const repositorio = criarRepositorioSolicitacoesAcesso(c.env.DB as D1Database);
    return c.json(await listarSolicitacoesAcesso(c.get("identidade"), new Date(), repositorio));
  });

  app.post("/api/v1/acesso/solicitacoes/:id/decisao", async (c) => {
    // Quem não é administrador recebe 403 antes de qualquer crítica ao corpo.
    const identidade = c.get("identidade");
    exigirAdministrador(identidade);
    const tipo = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (tipo !== "application/json") return problema(400);
    const corpo = await lerCorpo(c, decisao);
    if (corpo === undefined) return problema(422, "regra");

    const db = c.env.DB as D1Database;
    let decidida: Solicitacao | undefined;
    const decidir = comAuditoria(
      { entidade: "solicitacao_acesso", acao: corpo.decisao },
      criarRepositorioAuditoria(db),
      async (...args: Parameters<typeof decidirSolicitacaoAcesso>) => {
        const tomada = await decidirSolicitacaoAcesso(...args);
        decidida = tomada.solicitacao;
        return tomada.mudanca;
      },
    );
    await decidir(
      identidade,
      c.req.param("id"),
      corpo,
      new Date(),
      criarRepositorioSolicitacoesAcesso(db),
    );
    return c.json(decidida);
  });

  app.post("/api/v1/acesso/solicitacoes", async (c) => {
    if ((await lerCorpo(c, pedido)) === undefined) return problema(400);
    // O middleware de autenticação já exigiu o binding para resolver a identidade.
    const repositorio = criarRepositorioSolicitacoesAcesso(c.env.DB as D1Database);
    return c.json(await criarSolicitacaoAcesso(c.get("identidade"), new Date(), repositorio), 201);
  });
}
