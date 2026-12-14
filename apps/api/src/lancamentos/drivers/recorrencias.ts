/** Rotas de /api/v1/recorrencias e a geração diária chamada pelo Cron (FFN-ADR-010). */
import { ehDataIso, hojeEmSaoPaulo } from "@famfinance/core";
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerChaveDeCriacao } from "../../_plataforma/http/idempotencia";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarConsultaCategorias } from "../../administracao/index";
import { criarConsultaContas } from "../../contas/index";
import { criarRepositorioRecorrencias } from "../adapters/repositorio-recorrencias-d1";
import {
  alterarRecorrencia,
  criarRecorrencia,
  gerarPrevistos,
  listarRecorrencias,
} from "../application/recorrencias";

const data = z.string().refine(ehDataIso);

const nova = z.strictObject({
  contaId: z.string().max(26),
  categoriaId: z.string().max(26),
  descricao: z.string().trim().max(200).optional(),
  valorCentavos: z.int().positive(),
  diaDoMes: z.int().min(1).max(31),
  inicio: data,
  fim: data.optional(),
});

const alteracao = z
  .strictObject({ fim: data.optional(), ativa: z.boolean().optional() })
  .refine((corpo) => corpo.fim !== undefined || corpo.ativa !== undefined);

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const banco = (c: Context<AmbienteApp>) => c.env.DB as D1Database;

const dependencias = (d1: D1Database) => ({
  recorrencias: criarRepositorioRecorrencias(d1),
  contas: criarConsultaContas(d1),
  categorias: criarConsultaCategorias(d1),
});

export function gerarRecorrencias(d1: D1Database, agora: Date = new Date()) {
  return gerarPrevistos(hojeEmSaoPaulo(agora), dependencias(d1));
}

export function registrarRotasRecorrencias(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/recorrencias", async (c) =>
    c.json(await listarRecorrencias(c.get("identidade"), criarRepositorioRecorrencias(banco(c)))),
  );

  app.post("/api/v1/recorrencias", async (c) => {
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, nova);
    if (id === undefined || corpo === undefined) return problema(400);
    let status: 200 | 201 = 201;
    const criar = comAuditoria(
      { entidade: "recorrencia", acao: "criar" },
      criarRepositorioAuditoria(banco(c)),
      async (...args: Parameters<typeof criarRecorrencia>) => {
        const mudanca = await criarRecorrencia(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    return c.json(
      await criar(c.get("identidade"), id, corpo, hojeEmSaoPaulo(), dependencias(banco(c))),
      status,
    );
  });

  app.patch("/api/v1/recorrencias/:id", async (c) => {
    const corpo = await lerCorpo(c, alteracao);
    if (corpo === undefined) return problema(400);
    const alterar = comAuditoria(
      { entidade: "recorrencia", acao: "alterar" },
      criarRepositorioAuditoria(banco(c)),
      alterarRecorrencia,
    );
    return c.json(
      await alterar(
        c.get("identidade"),
        c.req.param("id"),
        corpo,
        hojeEmSaoPaulo(),
        criarRepositorioRecorrencias(banco(c)),
      ),
    );
  });
}
