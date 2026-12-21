/**
 * FFN-16 — um log JSON por requisição, só com `request_id`, rota, status e duração.
 * A rota é o padrão registrado (`/membros/:id`), nunca o caminho pedido.
 */
import type { MiddlewareHandler } from "hono";
import { routePath } from "hono/route";

import type { AmbienteApp } from "../http/app";

export const registroDeRequisicao: MiddlewareHandler<AmbienteApp> = async (c, next) => {
  const inicio = Date.now();
  const requestId = crypto.randomUUID();
  c.set("requestId", requestId);

  await next();

  console.log(
    JSON.stringify({
      request_id: requestId,
      rota: `${c.req.method} ${routePath(c, -1)}`,
      status: c.res.status,
      duracao_ms: Date.now() - inicio,
    }),
  );
};

/** Só o nome do erro: sem mensagem, stack, PII ou token (FFN-07). */
export function registrarErro(requestId: string | undefined, erro: Error): void {
  console.error(JSON.stringify({ request_id: requestId, erro: erro.name }));
}

/** FFN-ADR-015: só o desfecho da conferência; nunca e-mail, JWT, nonce ou IP (FFN-07). */
export function registrarMetodoLogin(evento: {
  requestId: string | undefined;
  metodo: "google" | "codigo_email" | "outro";
  modo: "observar" | "exigir";
  resultado: "aceito" | "observado" | "recusado";
}): void {
  console.log(
    JSON.stringify({
      request_id: evento.requestId,
      evento: "metodo_login_admin",
      metodo: evento.metodo,
      modo: evento.modo,
      resultado: evento.resultado,
    }),
  );
}

/** Diagnóstico do get-identity: só o status HTTP; sem URL, corpo, e-mail ou token (FFN-07). */
export function registrarGetIdentityNaoOk(status: number): void {
  console.log(JSON.stringify({ evento: "get_identity_nao_ok", status }));
}

/** Rotinas do Cron: só contagens e duração. A falha sobe, para a Cloudflare marcá-la. */
export async function registrarRotina(
  rotina: string,
  executar: () => Promise<Record<string, number>>,
): Promise<void> {
  const inicio = Date.now();
  try {
    const contagens = await executar();
    console.log(JSON.stringify({ rotina, ...contagens, duracao_ms: Date.now() - inicio }));
  } catch (erro) {
    console.error(JSON.stringify({ rotina, erro: erro instanceof Error ? erro.name : "Erro" }));
    throw erro;
  }
}

/** FFN-B-066: só o desfecho e a duração; sem ids de importação, de família nem de arquivo. */
export function registrarProcessamentoImportacao(resultado: string, duracaoMs: number): void {
  console.log(JSON.stringify({ rotina: "processar_importacao", resultado, duracao_ms: duracaoMs }));
}

/** Só as contagens do lote: nunca `clientId` nem conteúdo. O total mede a fila. */
export function registrarSincronizacao(requestId: string, itens: { resultado: string }[]): void {
  const quantos = (resultado: string) => itens.filter((i) => i.resultado === resultado).length;
  console.log(
    JSON.stringify({
      request_id: requestId,
      aplicadas: quantos("aplicada"),
      duplicadas: quantos("duplicada"),
      rejeitadas: quantos("rejeitada"),
    }),
  );
}
