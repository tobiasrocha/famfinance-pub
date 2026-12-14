/** FFN-07 — cabeçalhos de segurança de toda resposta do Worker. As telas usam `apps/web/public/_headers`. */
import type { MiddlewareHandler } from "hono";

const CABECALHOS = {
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  // Respostas com dado financeiro ou pessoal não ficam em cache nenhum.
  "Cache-Control": "no-store",
};

export const cabecalhosDeSeguranca: MiddlewareHandler = async (c, next) => {
  await next();
  for (const [nome, valor] of Object.entries(CABECALHOS)) c.res.headers.set(nome, valor);
};
