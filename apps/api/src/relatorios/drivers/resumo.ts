/** GET /api/v1/resumo-familiar — qualquer membro; sem parâmetros. */
import type { Hono } from "hono";

import type { AmbienteApp } from "../../_plataforma/http/app";
import { criarPoupadoPorMes } from "../../contas/index";
import { criarResumoLancamentos } from "../../lancamentos/index";
import { criarResumoDasMetas } from "../../metas/index";
import { criarConsultaOrcamento } from "../../orcamento/index";
import { consultarResumoFamiliar } from "../application/consultar-resumo-familiar";

export function registrarRotaResumo(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/resumo-familiar", async (c) => {
    // O middleware de autenticação já exigiu o binding para resolver a identidade.
    const d1 = c.env.DB as D1Database;
    return c.json(
      await consultarResumoFamiliar(c.get("identidade"), {
        poupado: criarPoupadoPorMes(d1),
        lancamentos: criarResumoLancamentos(d1),
        orcamento: criarConsultaOrcamento(d1),
        metas: criarResumoDasMetas(d1),
      }),
    );
  });
}
