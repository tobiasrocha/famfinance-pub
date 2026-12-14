/** FFN-ADR-013 — o R2 é privado: só o Worker lê e grava, pelo binding. */
import type { ArmazenamentoArquivos } from "../application/portas";

export function criarArmazenamentoR2(balde: R2Bucket): ArmazenamentoArquivos {
  return {
    async guardar(chave, conteudo, tipoMime) {
      await balde.put(chave, conteudo, { httpMetadata: { contentType: tipoMime } });
    },
    async abrir(chave) {
      return (await balde.get(chave))?.body;
    },
    async apagar(chave) {
      await balde.delete(chave);
    },
  };
}
