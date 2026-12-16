/** FFN-RF-023 e FFN-RF-035 — editar, trocar a conta, arquivar e mostrar aos filhos. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { TIPOS_RESERVA, type Meta } from "../domain/meta";

import type { CamposDaMeta, RepositorioMetas, ReservasDaFamilia } from "./repositorio-metas";

export interface AlteracaoDaMeta {
  nome?: string | undefined;
  valorAlvoCentavos?: number | undefined;
  prazo?: string | null | undefined;
  contaReservaId?: string | undefined;
  visivelFilhos?: boolean | undefined;
  arquivada?: boolean | undefined;
}

/** Só o que difere do valor atual conta; o resto é ignorado. */
function camposQueMudam(meta: Meta, entrada: AlteracaoDaMeta): CamposDaMeta {
  const campos: CamposDaMeta = {};
  if (entrada.nome !== undefined && entrada.nome !== meta.nome) campos.nome = entrada.nome;
  if (entrada.valorAlvoCentavos !== undefined && entrada.valorAlvoCentavos !== meta.valorAlvoCentavos) {
    campos.valorAlvoCentavos = entrada.valorAlvoCentavos;
  }
  if (entrada.prazo !== undefined && entrada.prazo !== meta.prazo) campos.prazo = entrada.prazo;
  if (entrada.contaReservaId !== undefined && entrada.contaReservaId !== meta.contaReservaId) {
    campos.contaReservaId = entrada.contaReservaId;
  }
  if (entrada.visivelFilhos !== undefined && entrada.visivelFilhos !== meta.visivelFilhos) {
    campos.visivelFilhos = entrada.visivelFilhos;
  }
  if (entrada.arquivada !== undefined && entrada.arquivada !== (meta.arquivadaEm !== null)) {
    campos.arquivadaEm = entrada.arquivada ? new Date().toISOString() : null;
  }
  return campos;
}

/** `hoje` é a data `YYYY-MM-DD` de São Paulo. */
export async function alterarMeta(
  identidade: Identidade,
  id: string,
  entrada: AlteracaoDaMeta,
  repositorio: RepositorioMetas,
  reservas: ReservasDaFamilia,
  hoje: string,
): Promise<Mudanca<Meta>> {
  const { familiaId } = exigirAdulto(identidade);
  const antes = await repositorio.buscar(familiaId, id);
  if (!antes) throw new FalhaDeRegra("nao_encontrado");

  const campos = camposQueMudam(antes, entrada);
  if (campos.contaReservaId !== undefined) {
    const conta = (await reservas(familiaId)).get(campos.contaReservaId);
    if (!conta) throw new FalhaDeRegra("nao_encontrado");
    if (conta.arquivada || !TIPOS_RESERVA.includes(conta.tipo)) throw new FalhaDeRegra("regra");
  }
  if (typeof campos.prazo === "string" && campos.prazo < hoje.slice(0, 7)) {
    throw new FalhaDeRegra("regra");
  }
  if (Object.keys(campos).length === 0) {
    return { entidadeId: id, antes, depois: antes, repetida: true };
  }
  if (!(await repositorio.atualizar(familiaId, id, campos))) throw new FalhaDeRegra("nao_encontrado");
  return { entidadeId: id, antes, depois: { ...antes, ...campos } };
}
