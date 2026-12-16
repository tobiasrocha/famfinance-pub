/** FFN-RF-017 — criar meta ligada a uma conta de reserva ativa. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { TIPOS_RESERVA, type Meta } from "../domain/meta";

import type { RepositorioMetas, ReservasDaFamilia } from "./repositorio-metas";

export interface NovaMeta {
  nome: string;
  contaReservaId: string;
  valorAlvoCentavos: number;
  prazo?: string | undefined;
  visivelFilhos?: boolean | undefined;
}

const igual = (meta: Meta, entrada: NovaMeta) =>
  meta.nome === entrada.nome &&
  meta.contaReservaId === entrada.contaReservaId &&
  meta.valorAlvoCentavos === entrada.valorAlvoCentavos &&
  meta.prazo === (entrada.prazo ?? null) &&
  meta.visivelFilhos === (entrada.visivelFilhos ?? false);

const repetida = (meta: Meta): Mudanca<Meta> => ({
  entidadeId: meta.id,
  antes: null,
  depois: meta,
  repetida: true,
});

/** `hoje` é a data `YYYY-MM-DD` de São Paulo. */
export async function criarMeta(
  identidade: Identidade,
  id: string,
  entrada: NovaMeta,
  repositorio: RepositorioMetas,
  reservas: ReservasDaFamilia,
  hoje: string,
): Promise<Mudanca<Meta>> {
  const { familiaId } = exigirAdulto(identidade);
  const anterior = await repositorio.buscar(familiaId, id);
  if (anterior) {
    if (!igual(anterior, entrada)) throw new FalhaDeRegra("estado");
    return repetida(anterior);
  }

  const conta = (await reservas(familiaId)).get(entrada.contaReservaId);
  if (!conta) throw new FalhaDeRegra("nao_encontrado");
  if (conta.arquivada || !TIPOS_RESERVA.includes(conta.tipo)) throw new FalhaDeRegra("regra");
  if (entrada.prazo !== undefined && entrada.prazo < hoje.slice(0, 7)) {
    throw new FalhaDeRegra("regra");
  }

  const meta: Meta = {
    id,
    nome: entrada.nome,
    contaReservaId: entrada.contaReservaId,
    valorAlvoCentavos: entrada.valorAlvoCentavos,
    prazo: entrada.prazo ?? null,
    criadaEm: new Date().toISOString(),
    visivelFilhos: entrada.visivelFilhos ?? false,
    arquivadaEm: null,
  };
  const inserida = await repositorio.criar(familiaId, meta);
  // Id que outro envio gravou no meio, ou que é de outra família: o cliente confere e tenta de novo.
  const gravada = await repositorio.buscar(familiaId, id);
  if (!gravada || !igual(gravada, entrada)) throw new FalhaDeRegra("estado");
  // Só quem inseriu audita: comparar `criadaEm` não separa dois envios no mesmo milissegundo.
  return inserida ? { entidadeId: id, antes: null, depois: gravada } : repetida(gravada);
}
