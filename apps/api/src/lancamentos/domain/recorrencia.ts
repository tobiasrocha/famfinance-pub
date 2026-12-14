/** FFN-ADR-010 — uma ocorrência por mês, identificada pela competência (`AAAA-MM`). */
import { mesesDepois, somarDias } from "@famfinance/core";

export interface Recorrencia {
  id: string;
  descricao: string;
  valorCentavos: number;
  contaId: string;
  categoriaId: string;
  diaDoMes: number;
  inicio: string;
  fim: string | null;
  ativa: boolean;
  /** Autor herdado pelas ocorrências. */
  criadoPor: string;
}

const proximoMes = (mes: string) => mesesDepois(`${mes}-01`, 1).slice(0, 7);

/** Do mês de `desde` até o fim do mês seguinte a `hoje`, dentro do início e do fim. */
export function ocorrencias(
  regra: Pick<Recorrencia, "diaDoMes" | "inicio" | "fim">,
  desde: string,
  hoje: string,
): { competencia: string; vencimento: string }[] {
  const ate = proximoMes(hoje.slice(0, 7));
  const lista: { competencia: string; vencimento: string }[] = [];
  const primeiro = desde > regra.inicio ? desde : regra.inicio;
  for (let mes = primeiro.slice(0, 7); mes <= ate; mes = proximoMes(mes)) {
    const dia = `${mes}-${String(regra.diaDoMes).padStart(2, "0")}`;
    const ultimo = somarDias(`${proximoMes(mes)}-01`, -1);
    // Dia que o mês não tem vira o último dele.
    const vencimento = dia < ultimo ? dia : ultimo;
    if (vencimento >= regra.inicio && (regra.fim === null || vencimento <= regra.fim)) {
      lista.push({ competencia: mes, vencimento });
    }
  }
  return lista;
}
