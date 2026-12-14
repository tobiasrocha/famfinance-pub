/**
 * Lê o corpo JSON validado por um schema Zod (allowlist). Exigir
 * `application/json` impede envio por formulário de outro site (CSRF, FFN-07).
 */
import type { Context } from "hono";
import type { ZodType } from "zod";

export async function lerCorpo<T>(c: Context, schema: ZodType<T>): Promise<T | undefined> {
  const tipo = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (tipo !== "application/json") return undefined;

  const corpo: unknown = await c.req.json().catch(() => undefined);
  return schema.safeParse(corpo).data;
}
