/** Entrada única da leitura: decodifica os bytes e escolhe o leitor pelo formato. */
import { lerCsv } from "./ler-csv";
import { lerOfxOfc } from "./ler-ofx-ofc";
import type { Formato, ResultadoLeitura } from "./transacao-extrato";

/** A spec recusa arquivo acima de 10 MB; a checagem vem antes de decodificar. */
export const MAX_BYTES = 10 * 1024 * 1024;

/** UTF-8 estrito; se o arquivo não for UTF-8 válido, Windows-1252 (padrão dos bancos). */
function decodificar(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function lerExtrato(formato: Formato, bytes: Uint8Array): ResultadoLeitura {
  if (bytes.length > MAX_BYTES) {
    return { ok: false, erros: [{ linha: 0, motivo: "Arquivo maior que 10 MB." }] };
  }
  const texto = decodificar(bytes);
  return formato === "ofx" || formato === "ofc" ? lerOfxOfc(texto) : lerCsv(texto);
}
