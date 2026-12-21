/** Produtor da fila `importacoes` (FFN-ADR-002); o consumidor está em `drivers/consumidor-fila.ts`. */
import type { FilaImportacoes } from "../application/portas";
import type { MensagemImportacao } from "../domain/importacao";

export function criarFilaImportacoes(fila: Queue<MensagemImportacao>): FilaImportacoes {
  return {
    async enfileirar(mensagem) {
      await fila.send(mensagem);
    },
  };
}
