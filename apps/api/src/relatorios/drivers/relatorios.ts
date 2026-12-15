/** GET /api/v1/relatorios/{categoria-orcamento, evolucao-12-meses, saldos} (FFN-RF-021). */
import { hojeEmSaoPaulo } from "@famfinance/core";
import type { Hono } from "hono";
import { z } from "zod";

import { exigirAdulto } from "../../_plataforma/auth/identidade";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { criarConsultaCategorias } from "../../administracao/index";
import { criarPoupadoPorMes, criarSaldosPorConta } from "../../contas/index";
import { criarTotaisPorMes } from "../../lancamentos/index";
import { criarConsultaOrcamento } from "../../orcamento/index";
import { relatorioCategoriaOrcamento } from "../application/relatorio-categoria-orcamento";
import { relatorioEvolucao } from "../application/relatorio-evolucao";
import { relatorioSaldos } from "../application/relatorio-saldos";

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export function registrarRotasRelatorios(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/relatorios/categoria-orcamento", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de validar a consulta
    const consultado = mes.safeParse(c.req.query("mes") ?? hojeEmSaoPaulo().slice(0, 7));
    if (!consultado.success) return problema(400);
    // O middleware de autenticação já exigiu o binding para resolver a identidade.
    const d1 = c.env.DB as D1Database;
    return c.json(
      await relatorioCategoriaOrcamento(
        c.get("identidade"),
        consultado.data,
        criarConsultaOrcamento(d1),
        criarConsultaCategorias(d1),
      ),
    );
  });

  app.get("/api/v1/relatorios/evolucao-12-meses", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de validar a consulta
    const consultado = mes.safeParse(c.req.query("mes") ?? hojeEmSaoPaulo().slice(0, 7));
    if (!consultado.success) return problema(400);
    const d1 = c.env.DB as D1Database;
    return c.json(
      await relatorioEvolucao(
        c.get("identidade"),
        consultado.data,
        criarTotaisPorMes(d1),
        criarPoupadoPorMes(d1),
      ),
    );
  });

  app.get("/api/v1/relatorios/saldos", async (c) => {
    exigirAdulto(c.get("identidade"));
    return c.json(
      await relatorioSaldos(c.get("identidade"), criarSaldosPorConta(c.env.DB as D1Database)),
    );
  });
}
