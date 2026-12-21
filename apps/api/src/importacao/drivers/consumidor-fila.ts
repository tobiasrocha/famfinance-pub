/** Consumidor da fila `importacoes` (FFN-ADR-002); só ids na mensagem, nada de dado pessoal no log (FFN-B-066). */
import { z } from "zod";

import type { AmbienteWorker } from "../../_plataforma/http/app";
import { registrarProcessamentoImportacao } from "../../_plataforma/observabilidade/logger";
import { criarArmazenamentoR2 } from "../adapters/armazenamento-r2";
import { criarRepositorioProcessamentoImportacoes } from "../adapters/repositorio-processamento-importacoes-d1";
import { processarImportacao } from "../application/processar-importacao";

/** Igual ao `max_retries` do `[[queues.consumers]]` no wrangler.toml; a entrega total é esta mais uma. */
const MAX_TENTATIVAS = 3;

const mensagemValida = z.object({ importacaoId: z.string().min(1), familiaId: z.string().min(1) });

async function tratar(mensagem: Message<unknown>, env: AmbienteWorker): Promise<void> {
  const lida = mensagemValida.safeParse(mensagem.body);
  // Mensagem fora do formato nunca vai dar certo: descartar em vez de repetir.
  if (!lida.success) {
    registrarProcessamentoImportacao("descartada", 0);
    return mensagem.ack();
  }
  const inicio = Date.now();
  const importacoes = criarRepositorioProcessamentoImportacoes(env.DB as D1Database);
  try {
    const resultado = await processarImportacao(lida.data, {
      importacoes,
      arquivos: criarArmazenamentoR2(env.ARQUIVOS as R2Bucket),
    });
    mensagem.ack();
    registrarProcessamentoImportacao(resultado, Date.now() - inicio);
  } catch {
    if (mensagem.attempts <= MAX_TENTATIVAS) {
      registrarProcessamentoImportacao("repetir", Date.now() - inicio);
      return mensagem.retry();
    }
    // Última tentativa: a importação não pode ficar "processando" para sempre.
    try {
      await importacoes.marcarErro(lida.data.familiaId, lida.data.importacaoId, [
        { linha: 0, motivo: "Falha ao processar." },
      ]);
      mensagem.ack();
      registrarProcessamentoImportacao("erro", Date.now() - inicio);
    } catch {
      // Sem como gravar o erro: a fila de mortas é a rede de segurança.
      registrarProcessamentoImportacao("morta", Date.now() - inicio);
      mensagem.retry();
    }
  }
}

export async function consumirFilaImportacoes(
  lote: MessageBatch<unknown>,
  env: AmbienteWorker,
): Promise<void> {
  for (const mensagem of lote.messages) await tratar(mensagem, env);
}
