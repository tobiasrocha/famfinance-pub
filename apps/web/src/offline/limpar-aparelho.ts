/** FFN-RF-033 — apaga o que o app guardou neste aparelho; "falhou" se alguma parte não saiu. */
import { esvaziarCopias } from "../api";
import { pausarFila, retomarFila, zerarFila } from "../rotas/lancar/envio";

import { esvaziar, type Limpeza } from "./armazenamento";
import { marcarForaEntrou } from "./marca-fora-entrou";
import { ULTIMA_CONTA } from "./ultima-conta";

function apagarUltimaConta(): Limpeza {
  try {
    localStorage.removeItem(ULTIMA_CONTA);
    return "apagado";
  } catch {
    return "falhou";
  }
}

/** Qualquer parte que falhou vale como falha; sem falha, "indisponivel" se o banco não abriu. */
function resumir(partes: Limpeza[]): Limpeza {
  if (partes.includes("falhou")) return "falhou";
  return partes.includes("indisponivel") ? "indisponivel" : "apagado";
}

export async function limparAparelho(): Promise<Limpeza> {
  // Antes de qualquer await: um envio em voo ou um prazo do "Desfazer" não pode regravar a fila.
  pausarFila();
  try {
    // Todas as partes são tentadas, mesmo que uma falhe: o que sair, sai.
    const copias = await esvaziarCopias();
    const fila = await esvaziar("fila");
    const resultado = resumir([copias, fila, apagarUltimaConta()]);
    // A falha de abertura pode ser transitória e haver cópias antigas: sem a marca, o offline as serviria.
    // A marca sai sozinha na próxima limpeza que der "apagado" (`esvaziarCopias`).
    if (resultado === "indisponivel") marcarForaEntrou();
    return resultado;
  } finally {
    // Com "falhou" o IndexedDB pode manter despesas que reaparecem no próximo `abrirFila`.
    zerarFila();
    retomarFila();
  }
}
