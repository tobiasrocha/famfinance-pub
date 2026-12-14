/** GET/POST /api/v1/contas e PATCH /api/v1/contas/{id}. */
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerChaveDeCriacao } from "../../_plataforma/http/idempotencia";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarMovimentos } from "../adapters/movimentos-d1";
import { criarRepositorioContas } from "../adapters/repositorio-contas-d1";
import { criarRepositorioTransferencias } from "../adapters/repositorio-transferencias-d1";
import { alterarConta } from "../application/alterar-conta";
import { cadastrarConta } from "../application/cadastrar-conta";
import { listarContas } from "../application/listar-contas";
import { BANCOS, TIPOS_CONTA } from "../domain/conta";

const campos = {
  nome: z.string().trim().min(1).max(60),
  banco: z.enum(BANCOS).nullable(),
  finalConta: z
    .string()
    .regex(/^\d{4}$/)
    .nullable(),
  saldoInicialCentavos: z.int(),
};

const nova = z.strictObject({
  nome: campos.nome,
  tipo: z.enum(TIPOS_CONTA),
  banco: campos.banco.optional(),
  finalConta: campos.finalConta.optional(),
  saldoInicialCentavos: campos.saldoInicialCentavos,
});

const alteracao = z
  .strictObject({
    nome: campos.nome.optional(),
    banco: campos.banco.optional(),
    finalConta: campos.finalConta.optional(),
    saldoInicialCentavos: campos.saldoInicialCentavos.optional(),
    arquivada: z.boolean().optional(),
  })
  .refine((corpo) => Object.values(corpo).some((valor) => valor !== undefined));

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const repositorio = (c: Context<AmbienteApp>) => criarRepositorioContas(c.env.DB as D1Database);
const movimentos = (c: Context<AmbienteApp>) => criarMovimentos(c.env.DB as D1Database);
const transferencias = (c: Context<AmbienteApp>) =>
  criarRepositorioTransferencias(c.env.DB as D1Database);
const auditoria = (c: Context<AmbienteApp>) => criarRepositorioAuditoria(c.env.DB as D1Database);

export function registrarRotasContas(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/contas", async (c) =>
    c.json(
      await listarContas(
        c.get("identidade"),
        c.req.query("arquivadas") === "true",
        repositorio(c),
        movimentos(c),
        transferencias(c),
      ),
    ),
  );

  app.post("/api/v1/contas", async (c) => {
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, nova);
    if (id === undefined || corpo === undefined) return problema(400);
    let status: 200 | 201 = 201;
    const cadastrar = comAuditoria(
      { entidade: "conta", acao: "criar" },
      auditoria(c),
      async (...args: Parameters<typeof cadastrarConta>) => {
        const mudanca = await cadastrarConta(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    return c.json(
      await cadastrar(c.get("identidade"), id, corpo, repositorio(c), movimentos(c)),
      status,
    );
  });

  app.patch("/api/v1/contas/:id", async (c) => {
    const corpo = await lerCorpo(c, alteracao);
    if (corpo === undefined) return problema(400);
    const alterar = comAuditoria(
      { entidade: "conta", acao: "alterar" },
      auditoria(c),
      alterarConta,
    );
    return c.json(
      await alterar(c.get("identidade"), c.req.param("id"), corpo, repositorio(c), movimentos(c)),
    );
  });
}
