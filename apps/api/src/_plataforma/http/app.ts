/**
 * Fábrica do app Hono do Worker.
 *
 * Criado em T-001.2 só com a rota pública
 * GET /api/v1/saude; T-001.5 acrescenta a autenticação. `AmbienteWorker` tipa os bindings declarados no
 * `wrangler.toml` (D1, R2, Queues, assets e variáveis do Access) para que o
 * Worker compile com os bindings corretos. Só o D1 tem uso real até aqui.
 */
import { Hono } from "hono";

import { registrarRotasAcesso } from "../../administracao/drivers/acesso";
import { registrarRotaAuditoria } from "../../administracao/drivers/auditoria";
import { registrarRotasCategorias } from "../../administracao/drivers/categorias";
import { registrarRotaEu } from "../../administracao/drivers/eu";
import { registrarRotasFlags } from "../../administracao/drivers/flags";
import { registrarRotasMembros } from "../../administracao/drivers/membros";
import { registrarRotasAjuda } from "../../ajuda/drivers/ajuda";
import { registrarRotasAjustes } from "../../contas/drivers/ajustes";
import { registrarRotasContas } from "../../contas/drivers/contas";
import { registrarRotasTransferencias } from "../../contas/drivers/transferencias";
import { registrarRotasAnexos } from "../../lancamentos/drivers/anexos";
import { registrarRotasLancamentos } from "../../lancamentos/drivers/lancamentos";
import { registrarRotasRecorrencias } from "../../lancamentos/drivers/recorrencias";
import { registrarRotasImportacoes } from "../../importacao/drivers/importacoes";
import { registrarRotasMetas } from "../../metas/drivers/metas";
import { registrarRotasOrcamentos } from "../../orcamento/drivers/orcamentos";
import { registrarRotaPainel } from "../../relatorios/drivers/painel";
import { registrarRotasRelatorios } from "../../relatorios/drivers/relatorios";
import { registrarRotaResumo } from "../../relatorios/drivers/resumo";
import type { Identidade } from "../auth/identidade";
import { autenticacao } from "../auth/middleware";
import { criarConsultaMetodoLogin } from "../auth/metodo-login-access";
import { criarVerificadorAccess } from "../auth/verificador-access";
import { respostaDeFalha } from "../erros/falhas";
import { problema } from "../erros/problema";
import { registrarErro, registroDeRequisicao } from "../observabilidade/logger";

import { cabecalhosDeSeguranca } from "./cabecalhos";
import { registrarRotaSaude } from "./saude";

export interface AmbienteWorker {
  ENVIRONMENT?: string;
  ADMIN_BOOTSTRAP_EMAIL?: string;
  /** "observar" | "exigir"; ausente ou inválido vale "exigir" (FFN-ADR-015). */
  ADMIN_METODO_LOGIN?: string;
  ACCESS_AUD?: string;
  ACCESS_TEAM_DOMAIN?: string;
  DEV_FAKE_USER_EMAIL?: string;
  /** Só em development: "codigo_email" simula o login por código. */
  DEV_FAKE_METODO_LOGIN?: string;
  DB?: D1Database;
  ARQUIVOS?: R2Bucket;
  FILA_IMPORTACOES?: unknown;
  FILA_NOTIFICACOES?: unknown;
  ASSETS?: unknown;
}

export interface AmbienteApp {
  Bindings: AmbienteWorker;
  Variables: { identidade: Identidade; requestId: string };
}

/** `buscar` e `buscarIdentidade` substituem o `fetch` do JWKS e do get-identity nos testes. */
export function criarApp(
  dependencias: { buscar?: typeof fetch; buscarIdentidade?: typeof fetch } = {},
): Hono<AmbienteApp> {
  const app = new Hono<AmbienteApp>();

  app.use("*", cabecalhosDeSeguranca);
  // Antes da autenticação, para registrar também as recusas.
  app.use("/api/v1/*", registroDeRequisicao);
  app.use(
    "/api/v1/*",
    autenticacao(
      criarVerificadorAccess(dependencias.buscar),
      criarConsultaMetodoLogin(
        dependencias.buscarIdentidade ? { fetch: dependencias.buscarIdentidade } : {},
      ),
    ),
  );
  app.notFound(() => problema(404));
  app.onError((erro, c) => {
    const falha = respostaDeFalha(erro);
    if (falha) return falha;
    registrarErro(c.get("requestId"), erro);
    return problema(500);
  });

  registrarRotaSaude(app);
  registrarRotaEu(app);
  registrarRotasAcesso(app);
  registrarRotasMembros(app);
  registrarRotaAuditoria(app);
  registrarRotasFlags(app);
  registrarRotasAjuda(app);
  registrarRotasImportacoes(app);
  registrarRotasContas(app);
  registrarRotasAjustes(app);
  registrarRotasTransferencias(app);
  registrarRotasCategorias(app);
  registrarRotasLancamentos(app);
  registrarRotasRecorrencias(app);
  registrarRotasAnexos(app);
  registrarRotaPainel(app);
  registrarRotasRelatorios(app);
  registrarRotaResumo(app);
  registrarRotasOrcamentos(app);
  registrarRotasMetas(app);

  return app;
}
