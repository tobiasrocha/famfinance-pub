/** FFN-RF-004 — corrige um previsto ou pago. O tipo não muda. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import type { Identidade } from "../../_plataforma/auth/identidade";
import type { Lancamento } from "../domain/lancamento";

import type { Dependencias } from "./criar-lancamento";
import { buscarDaFamilia, gravar } from "./transicionar-lancamento";

export interface AlteracaoDeLancamento {
  contaId?: string | undefined;
  categoriaId?: string | undefined;
  descricao?: string | undefined;
  valorCentavos?: number | undefined;
  vencimento?: string | undefined;
}

export async function alterarLancamento(
  identidade: Identidade,
  id: string,
  alteracao: AlteracaoDeLancamento,
  { lancamentos, contas, categorias }: Dependencias,
): Promise<Mudanca<Lancamento>> {
  const { familiaId, atual } = await buscarDaFamilia(identidade, id, lancamentos);
  if (atual.estado !== "previsto" && atual.estado !== "pago") throw new FalhaDeRegra("estado");

  // Com juros ou desconto, mudar só o valor previsto distorceria o que foi pago.
  const { valorCentavos = atual.valorCentavos } = alteracao;
  if (atual.jurosDescontoCentavos !== 0 && valorCentavos !== atual.valorCentavos) {
    throw new FalhaDeRegra("regra");
  }

  const contaId = alteracao.contaId ?? atual.contaId;
  const categoriaId = alteracao.categoriaId ?? atual.categoriaId;
  // Só o que muda é conferido: arquivar uma conta não trava a correção do que já era dela.
  if (contaId !== atual.contaId) {
    const conta = await contas.buscar(familiaId, contaId);
    if (!conta) throw new FalhaDeRegra("nao_encontrado");
    if (conta.arquivada) throw new FalhaDeRegra("conta_arquivada");
  }
  const categoria =
    categoriaId === null ? undefined : await categorias.buscar(familiaId, categoriaId);
  if (categoriaId !== atual.categoriaId) {
    if (!categoria) throw new FalhaDeRegra("nao_encontrado");
    if (categoria.arquivada) throw new FalhaDeRegra("categoria_arquivada");
    if (categoria.tipo !== atual.tipo) throw new FalhaDeRegra("tipo_categoria");
  }

  return gravar(
    familiaId,
    atual,
    {
      ...atual,
      contaId,
      categoriaId,
      descricao:
        alteracao.descricao === undefined
          ? atual.descricao
          : alteracao.descricao || (categoria?.nome ?? atual.descricao),
      valorCentavos,
      vencimento: alteracao.vencimento ?? atual.vencimento,
    },
    lancamentos,
  );
}
