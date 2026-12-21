/** FFN-ADR-013 — o R2 é privado: só o Worker lê e grava, pelo binding. */
import type { ArmazenamentoArquivos } from "../application/portas";

export function criarArmazenamentoR2(balde: R2Bucket): ArmazenamentoArquivos {
  return {
    async guardar(chave, conteudo) {
      await balde.put(chave, conteudo, { httpMetadata: { contentType: "application/octet-stream" } });
    },
    async apagar(chave) {
      await balde.delete(chave);
    },
    async ler(chave) {
      const objeto = await balde.get(chave);
      return objeto ? new Uint8Array(await objeto.arrayBuffer()) : null;
    },
  };
}
