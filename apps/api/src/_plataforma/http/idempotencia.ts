/** FFN-ADR-011 — `Idempotency-Key` (ULID) vira o `id` do recurso criado. */
import { ehUlid, gerarUlid } from "@famfinance/core";
import type { Context } from "hono";

/** Sem cabeçalho, gera um id; cabeçalho inválido devolve `undefined` (400). */
export function lerChaveDeCriacao(c: Context): string | undefined {
  const chave = c.req.header("idempotency-key");
  if (chave === undefined) return gerarUlid();
  return ehUlid(chave) ? chave : undefined;
}
