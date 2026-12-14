/** POST /api/v1/contas/{id}/ajustes — atualizar o saldo de uma reserva (FFN-RF-018). */
import { ehDataIso } from "@famfinance/core";
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { exigirAdulto } from "../../_plataforma/auth/identidade";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerChaveDeCriacao } from "../../_plataforma/http/idempotencia";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarMovimentos } from "../adapters/movimentos-d1";
import { criarRepositorioAjustes } from "../adapters/repositorio-ajustes-d1";
import { criarRepositorioContas } from "../adapters/repositorio-contas-d1";
import { ajustarSaldo } from "../application/ajustar-saldo";

// Saldo negativo e data futura são regra (422), não forma: ficam no caso de uso.
const novo = z.strictObject({
  novoSaldoCentavos: z.int(),
  data: z.string().refine(ehDataIso),
});

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const banco = (c: Context<AmbienteApp>) => c.env.DB as D1Database;

export function registrarRotasAjustes(app: Hono<AmbienteApp>): void {
  app.post("/api/v1/contas/:id/ajustes", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de ler o corpo
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, novo);
    if (id === undefined || corpo === undefined) return problema(400);
    let status: 200 | 201 = 201;
    const ajustar = comAuditoria(
      { entidade: "ajuste_saldo", acao: "criar" },
      criarRepositorioAuditoria(banco(c)),
      async (...args: Parameters<typeof ajustarSaldo>) => {
        const mudanca = await ajustarSaldo(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    return c.json(
      await ajustar(
        c.get("identidade"),
        id,
        c.req.param("id"),
        corpo,
        criarRepositorioContas(banco(c)),
        criarMovimentos(banco(c)),
        criarRepositorioAjustes(banco(c)),
      ),
      status,
    );
  });
}
