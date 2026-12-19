/** FFN-T04-CA-12 e CA-13 — o que a rota aceita antes de guardar o arquivo (FFN-B-062). */
import type { Formato } from "./transacao-extrato";

const BANCOS: ReadonlyMap<string, readonly Formato[]> = new Map([
  ["caixa", ["ofx", "ofc", "txt"]],
  ["generico", ["csv"]],
]);

export function bancoEFormatoValidos(banco: string, formato: string): formato is Formato {
  return (BANCOS.get(banco) as readonly string[] | undefined)?.includes(formato) ?? false;
}

const INICIO_BYTES = 8 * 1024;

/**
 * Conferência rasa, só pelo início do arquivo: a leitura de verdade é dos leitores (B-066).
 * OFX e OFC trazem a tag de abertura; TXT e CSV são texto, sem byte NUL.
 */
export function conferirTipo(formato: Formato, bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return false;
  const inicio = bytes.subarray(0, INICIO_BYTES);
  if (inicio.includes(0)) return false;
  if (formato === "txt" || formato === "csv") return true;
  return temTag(inicio, formato === "ofx" ? "<OFX" : "<OFC");
}

/** Busca ASCII sem diferenciar maiúsculas, direto nos bytes (sem depender de decodificador). */
function temTag(bytes: Uint8Array, tag: string): boolean {
  const alvo = Array.from(tag, (c) => c.charCodeAt(0));
  for (let i = 0; i + alvo.length <= bytes.length; i += 1) {
    if (alvo.every((c, j) => ((bytes[i + j] ?? 0) & 0xdf) === c || (bytes[i + j] === c))) return true;
  }
  return false;
}
