/**
 * FFN-T10-CA-25 — marca de que uma pessoa sem cadastro entrou neste aparelho. Enquanto existir,
 * o app não serve cópias offline: elas podem ser de um membro anterior e a limpeza pode ter falhado.
 */
const MARCA = "ffn.foraEntrou";

// Sem localStorage (modo restrito do navegador), não há como marcar; o app segue sem a marca.
function usarMarca<T>(acao: (loja: Storage) => T, padrao: T): T {
  try {
    return acao(localStorage);
  } catch {
    return padrao;
  }
}

export const marcarForaEntrou = () => usarMarca((loja) => loja.setItem(MARCA, "1"), undefined);

export const foraEntrou = () => usarMarca((loja) => loja.getItem(MARCA) !== null, false);

export const removerMarcaForaEntrou = () => usarMarca((loja) => loja.removeItem(MARCA), undefined);
