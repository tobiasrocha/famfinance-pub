import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import type { Anexo } from "../domain/anexo";
import type { Lancamento } from "../domain/lancamento";

import type { Pagina, RepositorioAnexos, RepositorioLancamentos } from "./portas";

export const POR_PAGINA = 50;

export type ItemDaLista = Lancamento & { anexos: Omit<Anexo, "lancamentoId">[] };

export async function listarLancamentos(
  identidade: Identidade,
  filtro: Omit<Pagina, "limite">,
  lancamentos: RepositorioLancamentos,
  anexos: RepositorioAnexos,
): Promise<{ itens: ItemDaLista[]; proximoCursor: string | null }> {
  const { familiaId } = exigirAdulto(identidade);
  // Um a mais só para saber se há próxima página.
  const linhas = await lancamentos.listar(familiaId, { ...filtro, limite: POR_PAGINA + 1 });
  const itens = linhas.slice(0, POR_PAGINA);
  const ultimo = linhas.length > POR_PAGINA ? itens.at(-1) : undefined;
  const daPagina = await anexos.doLancamentos(
    familiaId,
    itens.map((item) => item.id),
  );
  return {
    itens: itens.map((item) => ({
      ...item,
      anexos: daPagina
        .filter((anexo) => anexo.lancamentoId === item.id)
        .map(({ id, tipoMime, tamanhoBytes }) => ({ id, tipoMime, tamanhoBytes })),
    })),
    proximoCursor: ultimo ? `${ultimo.vencimento}_${ultimo.id}` : null,
  };
}
