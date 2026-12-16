/** FFN-RF-023 — consultar, definir e remover a meta de poupança da família. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { percentualValido } from "../domain/meta-poupanca";

import type { RepositorioMetaPoupanca } from "./repositorio-meta-poupanca";

export interface MetaPoupanca {
  percentual: number | null;
}

export async function consultarMetaPoupanca(
  identidade: Identidade,
  repositorio: RepositorioMetaPoupanca,
): Promise<MetaPoupanca> {
  const { familiaId } = exigirAdulto(identidade);
  return { percentual: await repositorio.ler(familiaId) };
}

export async function definirMetaPoupanca(
  identidade: Identidade,
  percentual: number | null,
  repositorio: RepositorioMetaPoupanca,
): Promise<Mudanca<MetaPoupanca>> {
  const { familiaId } = exigirAdulto(identidade);
  if (percentual !== null && !percentualValido(percentual)) throw new FalhaDeRegra("regra");

  const antes = { percentual: await repositorio.ler(familiaId) };
  const mudanca = { entidadeId: familiaId, antes, depois: { percentual } };
  if (antes.percentual === percentual) return { ...mudanca, repetida: true };
  await repositorio.definir(familiaId, percentual);
  return mudanca;
}
