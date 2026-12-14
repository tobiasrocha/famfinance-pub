/**
 * FFN-RF-029 — decorator de aplicação que grava `log_auditoria` (antes/depois) depois
 * de um caso de uso de escrita. Caso de uso que falha não gera registro.
 */
import type { Identidade } from "../auth/identidade";
import { gerarUlid } from "@famfinance/core";

/** O que um caso de uso auditado devolve; `antes` é `null` na criação. */
export interface Mudanca<T> {
  entidadeId: string;
  antes: T | null;
  depois: T;
  /** Envio repetido que não mudou nada: não entra no histórico (FFN-ADR-011). */
  repetida?: boolean;
}

export interface RegistroAuditoria {
  id: string;
  usuarioId: string;
  entidade: string;
  entidadeId: string;
  acao: string;
  antes: unknown;
  depois: unknown;
  em: string;
}

/** Porta do log. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioAuditoria {
  registrar(familiaId: string, registro: RegistroAuditoria): Promise<void>;
  /** Do mais recente para o mais antigo, com o nome de quem alterou. */
  listar(
    familiaId: string,
    limite: number,
  ): Promise<(RegistroAuditoria & { usuarioNome: string })[]>;
}

export function comAuditoria<Args extends unknown[], T>(
  tipo: { entidade: string; acao: string },
  auditoria: RepositorioAuditoria,
  casoDeUso: (identidade: Identidade, ...args: Args) => Promise<Mudanca<T>>,
): (identidade: Identidade, ...args: Args) => Promise<T> {
  return async (identidade, ...args) => {
    const mudanca = await casoDeUso(identidade, ...args);
    // O caso de uso já checou o papel; isto só restringe o tipo.
    if (identidade.tipo !== "membro") throw new Error("Escrita sem membro identificado");
    const { repetida, ...registro } = mudanca;
    if (!repetida) {
      await auditoria.registrar(identidade.familiaId, {
        id: gerarUlid(),
        usuarioId: identidade.usuarioId,
        ...tipo,
        ...registro,
        em: new Date().toISOString(),
      });
    }
    return mudanca.depois;
  };
}
