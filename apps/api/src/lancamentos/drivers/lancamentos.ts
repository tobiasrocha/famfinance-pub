/** Rotas de /api/v1/lancamentos e POST /api/v1/sync. */
import { ehDataIso, ehUlid } from "@famfinance/core";
import type { Context, Hono } from "hono";
import { z } from "zod";

import { comAuditoria, type Mudanca } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import type { Identidade } from "../../_plataforma/auth/identidade";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { lerChaveDeCriacao } from "../../_plataforma/http/idempotencia";
import { lerCorpo } from "../../_plataforma/http/ler-corpo";
import { registrarSincronizacao } from "../../_plataforma/observabilidade/logger";
import { criarConsultaCategorias } from "../../administracao/index";
import { criarConsultaContas } from "../../contas/index";
import { criarRepositorioAnexos } from "../adapters/repositorio-anexos-d1";
import { criarRepositorioLancamentos } from "../adapters/repositorio-lancamentos-d1";
import { criarRepositorioParcelamentos } from "../adapters/repositorio-parcelamentos-d1";
import { alterarLancamento } from "../application/alterar-lancamento";
import { aplicarSincronizacao } from "../application/aplicar-sincronizacao";
import { criarLancamento, type NovoLancamento } from "../application/criar-lancamento";
import { criarParcelamento } from "../application/criar-parcelamento";
import { listarLancamentos } from "../application/listar-lancamentos";
import {
  desfazerPagamento,
  mudarEstado,
  pagarLancamento,
} from "../application/transicionar-lancamento";
import type { Lancamento } from "../domain/lancamento";

const data = z.string().refine(ehDataIso);

const novo = z.strictObject({
  tipo: z.enum(["despesa", "receita"]),
  contaId: z.string().max(26),
  categoriaId: z.string().max(26),
  descricao: z.string().trim().max(200).optional(),
  valorCentavos: z.int().positive(),
  vencimento: data,
  pagoEm: data.optional(),
});

const parcelamento = novo
  .pick({ tipo: true, contaId: true, categoriaId: true, descricao: true })
  .extend({
    totalCentavos: z.int().positive(),
    parcelas: z.int().min(2).max(120),
    primeiroVencimento: data,
  });

// Ou muda o estado, ou corrige campos: nunca os dois no mesmo pedido.
const alteracao = z.union([
  z.strictObject({ estado: z.enum(["cancelado", "previsto"]) }),
  novo
    .pick({
      contaId: true,
      categoriaId: true,
      descricao: true,
      valorCentavos: true,
      vencimento: true,
    })
    .partial()
    .refine((corpo) => Object.values(corpo).some((valor) => valor !== undefined)),
]);

const pagamento = z.strictObject({
  pagoEm: data,
  valorPagoCentavos: z.int().positive().optional(),
  contaId: z.string().max(26).optional(),
});

// `payload` é conferido item a item: um inválido não derruba o lote.
const lote = z
  .array(
    z.strictObject({
      clientId: z.string().refine(ehUlid),
      tipo: z.literal("lancamento.criar"),
      criadoEm: z.iso.datetime({ offset: true }),
      payload: z.unknown(),
    }),
  )
  // Mais que isso estoura as 50 consultas do D1 por invocação.
  .max(10);

const cursor = z.string().transform((valor, contexto) => {
  const [vencimento = "", id = ""] = valor.split("_");
  if (ehDataIso(vencimento) && ehUlid(id)) return { vencimento, id };
  contexto.addIssue({ code: "custom" });
  return z.NEVER;
});

// Filtro desconhecido dá 400: ignorá-lo mostraria um resultado errado como se fosse certo.
const centavos = z
  .string()
  .regex(/^\d{1,12}$/)
  .transform(Number);

const consulta = z.strictObject({
  de: data.optional(),
  ate: data.optional(),
  cursor: cursor.optional(),
  q: z.string().trim().max(200).optional(),
  categoriaId: z.string().max(26).optional(),
  contaId: z.string().max(26).optional(),
  valorMin: centavos.optional(),
  valorMax: centavos.optional(),
  estado: z.enum(["previsto", "pago", "conciliado", "cancelado"]).optional(),
  tipo: z.enum(["despesa", "receita"]).optional(),
});

// O middleware de autenticação já exigiu o binding para resolver a identidade.
const banco = (c: Context<AmbienteApp>) => c.env.DB as D1Database;

/** Guarda cada consulta: num lote, a mesma conta e as categorias são lidas uma vez só. */
function lembrar<T>(buscar: (familiaId: string, id: string) => Promise<T>) {
  const lidas = new Map<string, Promise<T>>();
  return (familiaId: string, id: string) => {
    const chave = `${familiaId}/${id}`;
    const lida = lidas.get(chave) ?? buscar(familiaId, id);
    lidas.set(chave, lida);
    return lida;
  };
}

/** Criação auditada; as duas rotas que lançam passam por aqui. */
function criacao(d1: D1Database) {
  const contas = criarConsultaContas(d1);
  const categorias = criarConsultaCategorias(d1);
  const dependencias = {
    lancamentos: criarRepositorioLancamentos(d1),
    contas: { buscar: lembrar((familiaId, id) => contas.buscar(familiaId, id)) },
    categorias: { buscar: lembrar((familiaId, id) => categorias.buscar(familiaId, id)) },
  };
  return async (identidade: Identidade, id: string, dados: NovoLancamento) => {
    let repetida = false;
    const criar = comAuditoria(
      { entidade: "lancamento", acao: "criar" },
      criarRepositorioAuditoria(d1),
      async (...args: Parameters<typeof criarLancamento>) => {
        const mudanca = await criarLancamento(...args);
        repetida = mudanca.repetida === true;
        return mudanca;
      },
    );
    const lancamento = await criar(identidade, id, dados, dependencias);
    return { lancamento, repetida };
  };
}

/** O que as operações sobre um lançamento existente precisam. */
const dependencias = (d1: D1Database) => ({
  lancamentos: criarRepositorioLancamentos(d1),
  contas: criarConsultaContas(d1),
  categorias: criarConsultaCategorias(d1),
});

function auditado<Args extends unknown[]>(
  c: Context<AmbienteApp>,
  acao: string,
  casoDeUso: (identidade: Identidade, ...args: Args) => Promise<Mudanca<Lancamento>>,
) {
  return comAuditoria(
    { entidade: "lancamento", acao },
    criarRepositorioAuditoria(banco(c)),
    casoDeUso,
  );
}

export function registrarRotasLancamentos(app: Hono<AmbienteApp>): void {
  app.get("/api/v1/lancamentos", async (c) => {
    const filtro = consulta.safeParse(c.req.query()).data;
    if (filtro === undefined) return problema(400);
    const { cursor: depoisDe, ...filtros } = filtro;
    return c.json(
      await listarLancamentos(
        c.get("identidade"),
        { ...filtros, depoisDe },
        criarRepositorioLancamentos(banco(c)),
        criarRepositorioAnexos(banco(c)),
      ),
    );
  });

  app.post("/api/v1/lancamentos", async (c) => {
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, novo);
    if (id === undefined || corpo === undefined) return problema(400);
    const { lancamento, repetida } = await criacao(banco(c))(c.get("identidade"), id, corpo);
    return c.json(lancamento, repetida ? 200 : 201);
  });

  app.post("/api/v1/parcelamentos", async (c) => {
    const id = lerChaveDeCriacao(c);
    const corpo = await lerCorpo(c, parcelamento);
    if (id === undefined || corpo === undefined) return problema(400);
    let status: 200 | 201 = 201;
    const criar = comAuditoria(
      { entidade: "parcelamento", acao: "criar" },
      criarRepositorioAuditoria(banco(c)),
      async (...args: Parameters<typeof criarParcelamento>) => {
        const mudanca = await criarParcelamento(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    return c.json(
      await criar(c.get("identidade"), id, corpo, {
        ...dependencias(banco(c)),
        parcelamentos: criarRepositorioParcelamentos(banco(c)),
      }),
      status,
    );
  });

  app.post("/api/v1/sync", async (c) => {
    const operacoes = await lerCorpo(c, lote);
    if (operacoes === undefined) return problema(400);
    const criar = criacao(banco(c));
    const identidade = c.get("identidade");
    const resultados = await aplicarSincronizacao(
      identidade,
      operacoes.map(({ clientId, payload }) => ({ clientId, dados: novo.safeParse(payload).data })),
      (id, dados) => criar(identidade, id, dados),
    );
    registrarSincronizacao(c.get("requestId"), resultados);
    return c.json(resultados);
  });

  app.patch("/api/v1/lancamentos/:id", async (c) => {
    const corpo = await lerCorpo(c, alteracao);
    if (corpo === undefined) return problema(400);
    const identidade = c.get("identidade");
    const id = c.req.param("id");
    const deps = dependencias(banco(c));
    if (!("estado" in corpo)) {
      return c.json(await auditado(c, "alterar", alterarLancamento)(identidade, id, corpo, deps));
    }
    // Reativar um cancelado entra no histórico como alteração.
    const acao = corpo.estado === "cancelado" ? "cancelar" : "alterar";
    return c.json(
      await auditado(c, acao, mudarEstado)(identidade, id, corpo.estado, deps.lancamentos),
    );
  });

  app.post("/api/v1/lancamentos/:id/pagamento", async (c) => {
    const corpo = await lerCorpo(c, pagamento);
    if (corpo === undefined) return problema(400);
    const pagar = auditado(c, "pagar", pagarLancamento);
    return c.json(
      await pagar(c.get("identidade"), c.req.param("id"), corpo, dependencias(banco(c))),
    );
  });

  app.delete("/api/v1/lancamentos/:id/pagamento", async (c) => {
    const desfazer = auditado(c, "desfazer_pagamento", desfazerPagamento);
    return c.json(
      await desfazer(c.get("identidade"), c.req.param("id"), criarRepositorioLancamentos(banco(c))),
    );
  });
}
