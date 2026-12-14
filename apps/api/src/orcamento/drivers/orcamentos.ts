/** GET/PUT /api/v1/orcamentos e POST /api/v1/orcamentos/copia (FFN-RF-015). */
import { hojeEmSaoPaulo } from "@famfinance/core";
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { exigirAdulto } from "../../_plataforma/auth/identidade";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { criarConsultaCategorias } from "../../administracao/index";
import { criarConsumoPorCategoria } from "../../lancamentos/index";
import { criarRepositorioOrcamentos } from "../adapters/repositorio-orcamentos-d1";
import { consultarOrcamento } from "../application/consultar-orcamento";
import { copiarOrcamento } from "../application/copiar-orcamento";
import { definirOrcamento } from "../application/definir-orcamento";

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

// Teto e sinal do limite são regra (422), não forma: ficam no caso de uso.
const definicao = z.strictObject({
  mes,
  limites: z
    .array(z.strictObject({ categoriaId: z.string().min(1), limiteCentavos: z.int().nullable() }))
    .min(1)
    .max(50),
});
const copia = z.strictObject({ de: mes, para: mes });

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const banco = (c: Context<AmbienteApp>) => c.env.DB as D1Database;

export function registrarRotasOrcamentos(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/orcamentos", async (c) => {
    exigirAdulto(c.get("identidade"));
    const consultado = mes.safeParse(c.req.query("mes") ?? hojeEmSaoPaulo().slice(0, 7));
    if (!consultado.success) return problema(400);
    return c.json(
      await consultarOrcamento(
        c.get("identidade"),
        consultado.data,
        criarRepositorioOrcamentos(banco(c)),
        criarConsumoPorCategoria(banco(c)),
      ),
    );
  });

  app.put("/api/v1/orcamentos", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de ler o corpo
    const corpo = await lerCorpo(c, definicao);
    if (corpo === undefined) return problema(400);
    const definir = comAuditoria(
      { entidade: "orcamento", acao: "definir" },
      criarRepositorioAuditoria(banco(c)),
      definirOrcamento,
    );
    await definir(
      c.get("identidade"),
      corpo.mes,
      corpo.limites,
      criarRepositorioOrcamentos(banco(c)),
      (familiaId) => criarConsultaCategorias(banco(c)).porId(familiaId),
    );
    return c.json({ mes: corpo.mes });
  });

  app.post("/api/v1/orcamentos/copia", async (c) => {
    exigirAdulto(c.get("identidade")); // 403 antes de ler o corpo
    const corpo = await lerCorpo(c, copia);
    if (corpo === undefined) return problema(400);
    const copiar = comAuditoria(
      { entidade: "orcamento", acao: "copiar" },
      criarRepositorioAuditoria(banco(c)),
      copiarOrcamento,
    );
    return c.json(
      await copiar(c.get("identidade"), corpo.de, corpo.para, criarRepositorioOrcamentos(banco(c))),
    );
  });
}
