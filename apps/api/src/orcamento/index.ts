/** API pública do módulo `orcamento` (FFN-02). */
import { criarConsumoPorCategoria } from "../lancamentos/index";

import { criarRepositorioOrcamentos } from "./adapters/repositorio-orcamentos-d1";
import { listarOrcamentoDoMes } from "./application/consultar-orcamento";

export function criarConsultaOrcamento(d1: D1Database) {
  const repositorio = criarRepositorioOrcamentos(d1);
  const consumo = criarConsumoPorCategoria(d1);
  return {
    /** Sem checar papel: quem chama checa. */
    doMes(familiaId: string, mes: string) {
      return listarOrcamentoDoMes(familiaId, mes, repositorio, consumo);
    },
  };
}
