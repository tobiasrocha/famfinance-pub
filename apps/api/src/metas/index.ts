/** API pública do módulo `metas` (FFN-02). */
import { criarConsultaReservas } from "../contas/index";

import { criarRepositorioMetaPoupanca } from "./adapters/repositorio-meta-poupanca-d1";
import { criarRepositorioMetas } from "./adapters/repositorio-metas-d1";
import { progressoDaMeta } from "./domain/meta";

export function criarResumoDasMetas(d1: D1Database) {
  const metas = criarRepositorioMetas(d1);
  const reservas = criarConsultaReservas(d1);
  const poupanca = criarRepositorioMetaPoupanca(d1);
  return {
    /** Só nome e progresso das metas ativas e marcadas para os filhos (FFN-T09-CA-03 e CA-07). */
    async visiveisAosFilhos(familiaId: string) {
      const [ativas, contas] = await Promise.all([
        metas.listar(familiaId, false),
        reservas.daFamilia(familiaId),
      ]);
      return ativas.flatMap((meta) => {
        const conta = contas.get(meta.contaReservaId);
        if (!meta.visivelFilhos || !conta) return [];
        return [
          { nome: meta.nome, ...progressoDaMeta(conta.saldoCentavos, meta.valorAlvoCentavos) },
        ];
      });
    },
    metaDePoupanca: (familiaId: string) => poupanca.ler(familiaId),
  };
}
