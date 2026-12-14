/** GET/POST /api/v1/transferencias e DELETE /api/v1/transferencias/{id}. */
import { ehDataIso, hojeEmSaoPaulo } from "@famfinance/core";
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerChaveDeCriacao } from "../../_plataforma/http/idempotencia";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarRepositorioContas } from "../adapters/repositorio-contas-d1";
import { criarRepositorioTransferencias } from "../adapters/repositorio-transferencias-d1";
import {
  cancelarTransferencia,
  listarTransferencias,
  registrarTransferencia,
} from "../application/transferencias";

const nova = z.strictObject({
  contaOrigemId: z.string().min(1),
  contaDestinoId: z.string().min(1),
  valorCentavos: z.int().positive(),
  data: z.string().refine(ehDataIso),
});

const mesValido = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const contas = (c: Context<AmbienteApp>) => criarRepositorioContas(c.env.DB as D1Database);
const repositorio = (c: Context<AmbienteApp>) =>
  criarRepositorioTransferencias(c.env.DB as D1Database);
const auditoria = (c: Context<AmbienteApp>) => criarRepositorioAuditoria(c.env.DB as D1Database);

export function registrarRotasTransferencias(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/transferencias", async (c) => {
    const mes = mesValido.safeParse(c.req.query("mes") ?? hojeEmSaoPaulo().slice(0, 7));
    if (!mes.success) return problema(400);
    return c.json(await listarTransferencias(c.get("identidade"), mes.data, repositorio(c)));
  });

  app.post("/api/v1/transferencias", async (c) => {
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, nova);
    if (id === undefined || corpo === undefined) return problema(400);
    let status: 200 | 201 = 201;
    const registrar = comAuditoria(
      { entidade: "transferencia", acao: "criar" },
      auditoria(c),
      async (...args: Parameters<typeof registrarTransferencia>) => {
        const mudanca = await registrarTransferencia(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    return c.json(
      await registrar(c.get("identidade"), id, corpo, contas(c), repositorio(c)),
      status,
    );
  });

  app.delete("/api/v1/transferencias/:id", async (c) => {
    const cancelar = comAuditoria(
      { entidade: "transferencia", acao: "cancelar" },
      auditoria(c),
      cancelarTransferencia,
    );
    return c.json(await cancelar(c.get("identidade"), c.req.param("id"), repositorio(c)));
  });
}
