/** FFN-T10-CA-20 a CA-24 — o fluxo de "Sair e apagar dados deste aparelho", sem tela. */
import { ATRASO_AVISO_MS, type Limpeza } from "../../offline/armazenamento";

export interface Dependencias {
  online: boolean;
  contarNaoEnviadas: () => number;
  enviarFila: () => Promise<void>;
  limparAparelho: () => Promise<Limpeza>;
}

export type Resultado =
  | { tipo: "apagado" }
  /** Sem internet: os dados saíram, mas a sessão do Access segue aberta (CA-23). */
  | { tipo: "apagado-offline" }
  /** O armazenamento não abre: não há dados guardados; avisa e deixa sair. */
  | { tipo: "indisponivel" }
  | { tipo: "pendencias"; n: number }
  | { tipo: "erro" };

/** Vai ao logout do Access; com o aviso de armazenamento, espera um pouco para ele ser lido. */
export function encerrarSessao(
  resultado: Resultado,
  online: boolean,
  ir: () => void,
  atrasoMs = ATRASO_AVISO_MS,
) {
  if (resultado.tipo === "apagado") ir();
  else if (resultado.tipo === "indisponivel" && online) setTimeout(ir, atrasoMs);
}

/** `mesmoAssim`: a pessoa já confirmou, em separado, que aceita perder o que não foi enviado. */
export async function sairEApagar(
  dep: Dependencias,
  { mesmoAssim = false }: { mesmoAssim?: boolean } = {},
): Promise<Resultado> {
  // Qualquer exceção vira erro: a tela nunca fica presa em "enviando" ou "apagando" (CA-24).
  try {
    if (!mesmoAssim) {
      if (dep.online && dep.contarNaoEnviadas() > 0) await dep.enviarFila();
      const n = dep.contarNaoEnviadas();
      if (n > 0) return { tipo: "pendencias", n };
    }
    const limpeza = await dep.limparAparelho();
    if (limpeza === "falhou") return { tipo: "erro" };
    if (limpeza === "indisponivel") return { tipo: "indisponivel" };
    return { tipo: dep.online ? "apagado" : "apagado-offline" };
  } catch {
    return { tipo: "erro" };
  }
}
