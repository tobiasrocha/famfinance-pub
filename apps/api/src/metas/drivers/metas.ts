/** Rotas de metas e da meta de poupança (FFN-RF-017, FFN-RF-023, FFN-RF-035). */
import { hojeEmSaoPaulo } from "@famfinance/core";
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { exigirAdulto } from "../../_plataforma/auth/identidade";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerChaveDeCriacao } from "../../_plataforma/http/idempotencia";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarConsultaReservas } from "../../contas/index";
import { criarRepositorioMetaPoupanca } from "../adapters/repositorio-meta-poupanca-d1";
import { criarRepositorioMetas } from "../adapters/repositorio-metas-d1";
import { alterarMeta } from "../application/alterar-meta";
import { criarMeta } from "../application/criar-meta";
import { listarMetas } from "../application/listar-metas";
import { consultarMetaPoupanca, definirMetaPoupanca } from "../application/meta-poupanca";
import { VALOR_ALVO_MAXIMO_CENTAVOS } from "../domain/meta";

// Prazo vencido e tipo da conta são regra (422), não forma: ficam no caso de uso.
const nova = z.strictObject({
  nome: z.string().trim().min(1).max(60),
  contaReservaId: z.string().min(1),
  valorAlvoCentavos: z.int().min(1).max(VALOR_ALVO_MAXIMO_CENTAVOS),
  prazo: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  visivelFilhos: z.boolean().optional(),
});

const alteracao = z
  .strictObject({
    nome: z.string().trim().min(1).max(60),
    valorAlvoCentavos: z.int().min(1).max(VALOR_ALVO_MAXIMO_CENTAVOS),
    prazo: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .nullable(),
    contaReservaId: z.string().min(1),
    visivelFilhos: z.boolean(),
    arquivada: z.boolean(),
  })
  .partial()
  .refine((corpo) => Object.keys(corpo).length > 0);

// Faixa e decimal são regra (422): ficam no domínio.
const poupanca = z.strictObject({ percentual: z.number().nullable() });

const filtro = z.enum(["true", "false"]).optional();

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const banco = (c: Context<AmbienteApp>) => c.env.DB as D1Database;

export function registrarRotasMetas(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/metas", async (c) => {
    exigirAdulto(c.get("identidade"));
    const arquivadas = filtro.safeParse(c.req.query("arquivadas"));
    if (!arquivadas.success) return problema(400);
    return c.json({
      metas: await listarMetas(
        c.get("identidade"),
        criarRepositorioMetas(banco(c)),
        (familiaId) => criarConsultaReservas(banco(c)).daFamilia(familiaId),
        arquivadas.data === "true",
      ),
    });
  });

  app.post("/api/v1/metas", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de ler o corpo
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, nova);
    if (id === undefined || corpo === undefined) return problema(400);
    let status: 200 | 201 = 201;
    const criar = comAuditoria(
      { entidade: "meta", acao: "criar" },
      criarRepositorioAuditoria(banco(c)),
      async (...args: Parameters<typeof criarMeta>) => {
        const mudanca = await criarMeta(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    return c.json(
      await criar(
        c.get("identidade"),
        id,
        corpo,
        criarRepositorioMetas(banco(c)),
        (familiaId) => criarConsultaReservas(banco(c)).daFamilia(familiaId),
        hojeEmSaoPaulo(),
      ),
      status,
    );
  });

  app.patch("/api/v1/metas/:id", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de ler o corpo
    const corpo = await lerCorpo(c, alteracao);
    if (corpo === undefined) return problema(400);
    const alterar = comAuditoria(
      { entidade: "meta", acao: "alterar" },
      criarRepositorioAuditoria(banco(c)),
      alterarMeta,
    );
    return c.json(
      await alterar(
        c.get("identidade"),
        c.req.param("id"),
        corpo,
        criarRepositorioMetas(banco(c)),
        (familiaId) => criarConsultaReservas(banco(c)).daFamilia(familiaId),
        hojeEmSaoPaulo(),
      ),
    );
  });
  app.get("/api/v1/meta-poupanca", async (c) => {
    exigirAdulto(c.get("identidade"));
    return c.json(
      await consultarMetaPoupanca(c.get("identidade"), criarRepositorioMetaPoupanca(banco(c))),
    );
  });

  app.put("/api/v1/meta-poupanca", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de ler o corpo
    const corpo = await lerCorpo(c, poupanca);
    if (corpo === undefined) return problema(400);
    const definir = comAuditoria(
      { entidade: "meta_poupanca", acao: "alterar" },
      criarRepositorioAuditoria(banco(c)),
      definirMetaPoupanca,
    );
    return c.json(
      await definir(
        c.get("identidade"),
        corpo.percentual,
        criarRepositorioMetaPoupanca(banco(c)),
      ),
    );
  });
}
