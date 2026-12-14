import type { LimiteDoMes } from "../domain/orcamento";

/** Porta de persistência. Toda operação recebe a família (FFN-ADR-007). */
export interface RepositorioOrcamentos {
  /** Os limites definidos no mês. */
  listar(familiaId: string, mes: string): Promise<(LimiteDoMes & { limiteCentavos: number })[]>;
  /** Grava tudo ou nada: upsert por (família, categoria, mês); `null` remove o limite. */
  definir(familiaId: string, mes: string, limites: LimiteDoMes[]): Promise<void>;
  /** Copia só o que o mês de destino ainda não tem; devolve quantos limites entraram. */
  copiar(familiaId: string, de: string, para: string): Promise<number>;
}

/** Consumo do mês por categoria; vem da API pública de `lancamentos`. */
export interface ConsumoPorCategoria {
  doMes(familiaId: string, mes: string): Promise<ReadonlyMap<string, number>>;
}
