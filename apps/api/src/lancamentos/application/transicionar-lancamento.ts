/**
 * FFN-RF-004 — ciclo de vida (diagrama de FFN-13). Cada operação é idempotente pelo
 * próprio estado: repetir o que já vale não grava nem audita (FFN-ADR-011).
 */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import type { EstadoLancamento, Lancamento } from "../domain/lancamento";

import type { ConsultaContas, RepositorioLancamentos } from "./portas";

export interface Pagamento {
  pagoEm: string;
  valorPagoCentavos?: number | undefined;
  contaId?: string | undefined;
}

export async function buscarDaFamilia(
  identidade: Identidade,
  id: string,
  lancamentos: RepositorioLancamentos,
): Promise<{ familiaId: string; atual: Lancamento }> {
  const { familiaId } = exigirAdulto(identidade);
  const atual = await lancamentos.buscar(familiaId, id);
  if (atual === undefined) throw new FalhaDeRegra("nao_encontrado");
  return { familiaId, atual };
}

export const semMudanca = (atual: Lancamento): Mudanca<Lancamento> => ({
  entidadeId: atual.id,
  antes: atual,
  depois: atual,
  repetida: true,
});

/** Só grava se o estado continuar o mesmo que foi lido. */
export async function gravar(
  familiaId: string,
  antes: Lancamento,
  depois: Lancamento,
  lancamentos: RepositorioLancamentos,
): Promise<Mudanca<Lancamento>> {
  const gravou = await lancamentos.alterar(
    familiaId,
    depois,
    antes.estado,
    new Date().toISOString(),
  );
  if (!gravou) throw new FalhaDeRegra("estado");
  return { entidadeId: antes.id, antes, depois };
}

export async function pagarLancamento(
  identidade: Identidade,
  id: string,
  pagamento: Pagamento,
  { lancamentos, contas }: { lancamentos: RepositorioLancamentos; contas: ConsultaContas },
): Promise<Mudanca<Lancamento>> {
  const { familiaId, atual } = await buscarDaFamilia(identidade, id, lancamentos);
  const contaId = pagamento.contaId ?? atual.contaId;
  const juros =
    pagamento.valorPagoCentavos === undefined
      ? undefined
      : pagamento.valorPagoCentavos - atual.valorCentavos;

  if (atual.estado === "pago") {
    const mesmo =
      atual.pagoEm === pagamento.pagoEm &&
      atual.contaId === contaId &&
      (juros === undefined || juros === atual.jurosDescontoCentavos);
    if (mesmo) return semMudanca(atual);
  }
  if (atual.estado !== "previsto") throw new FalhaDeRegra("estado");

  const conta = await contas.buscar(familiaId, contaId);
  if (!conta) throw new FalhaDeRegra("nao_encontrado");
  if (conta.arquivada) throw new FalhaDeRegra("conta_arquivada");

  return gravar(
    familiaId,
    atual,
    {
      ...atual,
      estado: "pago",
      contaId,
      pagoEm: pagamento.pagoEm,
      jurosDescontoCentavos: juros ?? 0,
    },
    lancamentos,
  );
}

/** Estado de onde se pode chegar a cada destino. */
const ORIGEM = { cancelado: "previsto", previsto: "cancelado" } as const satisfies Partial<
  Record<EstadoLancamento, EstadoLancamento>
>;

/** Cancela um previsto ou reativa um cancelado. */
export async function mudarEstado(
  identidade: Identidade,
  id: string,
  estado: keyof typeof ORIGEM,
  lancamentos: RepositorioLancamentos,
): Promise<Mudanca<Lancamento>> {
  const { familiaId, atual } = await buscarDaFamilia(identidade, id, lancamentos);
  if (atual.estado === estado) return semMudanca(atual);
  if (atual.estado !== ORIGEM[estado]) throw new FalhaDeRegra("estado");
  return gravar(familiaId, atual, { ...atual, estado }, lancamentos);
}

export async function desfazerPagamento(
  identidade: Identidade,
  id: string,
  lancamentos: RepositorioLancamentos,
): Promise<Mudanca<Lancamento>> {
  const { familiaId, atual } = await buscarDaFamilia(identidade, id, lancamentos);
  if (atual.estado === "previsto") return semMudanca(atual);
  if (atual.estado !== "pago") throw new FalhaDeRegra("estado");
  return gravar(
    familiaId,
    atual,
    { ...atual, estado: "previsto", pagoEm: null, jurosDescontoCentavos: 0 },
    lancamentos,
  );
}
