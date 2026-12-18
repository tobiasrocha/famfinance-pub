/** FFN-T04-CA-06 e CA-08 — chave de duplicidade por transação (SHA-256 em hexadecimal). */
import type { TransacaoExtrato } from "./transacao-extrato";

/**
 * Versão da chave: mudar `limparDescricao` ou os campos muda as chaves já gravadas, então a
 * versão entra no hash e uma mudança de regra vira "v2" de forma explícita.
 */
const VERSAO = "v1";
const TAMANHO_LOTE = 500;

async function sha256(texto: string): Promise<string> {
  const resumo = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(resumo), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Linhas idênticas no mesmo arquivo recebem a ocorrência (1ª, 2ª...), para duas compras iguais
 * não virarem uma. Documento repetido com data, valor ou histórico diferentes não colide.
 */
export async function chavesDoExtrato(
  contaId: string,
  transacoes: TransacaoExtrato[],
): Promise<string[]> {
  const vistas = new Map<string, number>();
  const entradas = transacoes.map((t) => {
    const campos = [contaId, t.data, t.valorCentavos, t.documento, t.descricao];
    const ocorrencia = (vistas.get(JSON.stringify(campos)) ?? 0) + 1;
    vistas.set(JSON.stringify(campos), ocorrencia);
    return JSON.stringify([VERSAO, ...campos, ocorrencia]);
  });
  const chaves: string[] = [];
  for (let i = 0; i < entradas.length; i += TAMANHO_LOTE) {
    chaves.push(...(await Promise.all(entradas.slice(i, i + TAMANHO_LOTE).map(sha256))));
  }
  return chaves;
}
