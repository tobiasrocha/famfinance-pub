/** FFN-RF-017 — metas da família com o progresso calculado no servidor. */
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { progressoDaMeta } from "../domain/meta";

import type { RepositorioMetas, ReservasDaFamilia } from "./repositorio-metas";

export interface MetaComProgresso {
  id: string;
  nome: string;
  contaReservaId: string;
  contaNome: string;
  contaArquivada: boolean;
  valorAlvoCentavos: number;
  prazo: string | null;
  saldoCentavos: number;
  progressoPercentual: number;
  atingida: boolean;
  visivelFilhos: boolean;
  arquivada: boolean;
}

export async function listarMetas(
  identidade: Identidade,
  repositorio: RepositorioMetas,
  reservas: ReservasDaFamilia,
  arquivadas: boolean,
): Promise<MetaComProgresso[]> {
  const { familiaId } = exigirAdulto(identidade);
  const [metas, contas] = await Promise.all([repositorio.listar(familiaId, arquivadas), reservas(familiaId)]);
  return metas.flatMap((meta) => {
    const conta = contas.get(meta.contaReservaId);
    if (!conta) return []; // a FK impede; só protege contra conta de outra família
    return [
      {
        id: meta.id,
        nome: meta.nome,
        contaReservaId: meta.contaReservaId,
        contaNome: conta.nome,
        contaArquivada: conta.arquivada,
        valorAlvoCentavos: meta.valorAlvoCentavos,
        prazo: meta.prazo,
        visivelFilhos: meta.visivelFilhos,
        arquivada: meta.arquivadaEm !== null,
        saldoCentavos: conta.saldoCentavos,
        ...progressoDaMeta(conta.saldoCentavos, meta.valorAlvoCentavos),
      },
    ];
  });
}
