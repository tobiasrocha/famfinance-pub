/**
 * FFN-ADR-005 / FFN-RF-033 — autentica toda rota `/api/v1/*`, exceto a de saúde, e
 * publica a identidade no contexto. Quem não é membro só vê o próprio status e pede acesso.
 */
import { gerarUlid } from "@famfinance/core";
import type { Context, MiddlewareHandler } from "hono";

import { criarRepositorioAuditoria } from "../auditoria/repositorio-auditoria-d1";
import { problema } from "../erros/problema";
import type { AmbienteApp, AmbienteWorker } from "../http/app";
import { registrarErro, registrarMetodoLogin } from "../observabilidade/logger";

import { resolverIdentidade } from "./bootstrap";
import type { EventoMetodoLogin, Membro, ObterMetodoLogin } from "./identidade";
import type { ConsultarMetodoLogin, MetodoLogin } from "./metodo-login";
import { criarRepositorioIdentidade } from "./repositorio-identidade-d1";
import type { VerificarToken } from "./verificador-access";

interface Sessao {
  email: string;
  metodo: ObterMetodoLogin;
}

async function sessaoAutenticada(
  env: AmbienteWorker,
  token: string | undefined,
  verificar: VerificarToken,
  consultarMetodo: ConsultarMetodoLogin,
): Promise<Sessao | undefined> {
  // Lista de permissão: só "development" aceita o usuário simulado (FFN-07).
  if (env.ENVIRONMENT === "development" && env.DEV_FAKE_USER_EMAIL) {
    const simulado: MetodoLogin =
      env.DEV_FAKE_METODO_LOGIN === "codigo_email" ? "codigo_email" : "google";
    return { email: env.DEV_FAKE_USER_EMAIL, metodo: () => Promise.resolve(simulado) };
  }
  if (!token) return undefined;
  if (!env.ACCESS_AUD || !env.ACCESS_TEAM_DOMAIN) {
    throw new Error("Cloudflare Access não configurado");
  }
  const cfg = { audiencia: env.ACCESS_AUD, dominioDoTime: env.ACCESS_TEAM_DOMAIN };
  const aceito = await verificar(token, cfg);
  if (aceito === undefined) return undefined;
  return {
    email: aceito.email,
    metodo: () => consultarMetodo(token, cfg, aceito.email, aceito.identityNonce),
  };
}

/** Lista de permissão de quem passou pelo Access mas não é membro (FFN-T13-CA-02). */
const ROTAS_SEM_CADASTRO = ["GET /api/v1/eu", "POST /api/v1/acesso/solicitacoes"];

/**
 * FFN-RF-029: a recusa do administrador entra no histórico só em `GET /api/v1/eu` (o app
 * abre por ela), para não repetir uma linha a cada rota. Sem e-mail, IP, nonce ou token.
 * Best effort: se a gravação falhar, só o nome do erro vai ao log e o 403 da regra segue.
 */
async function auditarRecusa(
  db: D1Database,
  c: Context<AmbienteApp>,
  evento: EventoMetodoLogin,
  membro: Membro | undefined,
): Promise<void> {
  if (membro === undefined || evento.resultado !== "recusado") return;
  if (c.req.method !== "GET" || c.req.path !== "/api/v1/eu") return;
  try {
    await criarRepositorioAuditoria(db).registrar(membro.familiaId, {
      id: gerarUlid(),
      usuarioId: membro.usuarioId,
      entidade: "sessao",
      entidadeId: membro.usuarioId,
      acao: "login_recusado",
      antes: null,
      depois: { motivo: "metodo_nao_google", metodo: evento.metodo },
      em: new Date().toISOString(),
    });
  } catch (erro) {
    registrarErro(c.get("requestId"), erro instanceof Error ? erro : new Error("Erro"));
  }
}

export function autenticacao(
  verificar: VerificarToken,
  consultarMetodo: ConsultarMetodoLogin,
): MiddlewareHandler<AmbienteApp> {
  return async (c, next) => {
    if (c.req.method === "GET" && c.req.path === "/api/v1/saude") return next();

    const sessao = await sessaoAutenticada(
      c.env,
      c.req.header("Cf-Access-Jwt-Assertion"),
      verificar,
      consultarMetodo,
    );
    if (sessao === undefined) return problema(401);
    const db = c.env.DB;
    if (!db) throw new Error("Binding DB ausente");

    const identidade = await resolverIdentidade(
      criarRepositorioIdentidade(db),
      sessao.email,
      c.env.ADMIN_BOOTSTRAP_EMAIL,
      {
        modo: c.env.ADMIN_METODO_LOGIN,
        metodo: sessao.metodo,
        observador: async (evento, membro) => {
          registrarMetodoLogin({ requestId: c.get("requestId"), ...evento });
          await auditarRecusa(db, c, evento, membro);
        },
      },
    );
    if (
      identidade.tipo === "sem_cadastro" &&
      !ROTAS_SEM_CADASTRO.includes(`${c.req.method} ${c.req.path}`)
    ) {
      return problema(403);
    }
    c.set("identidade", identidade);
    return next();
  };
}
