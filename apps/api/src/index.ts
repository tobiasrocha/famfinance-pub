/**
 * Ponto de entrada do Worker. Entrypoints do inventário fechado (FFN-ADR-002):
 * API e assets (`fetch`), o Cron diário (`scheduled`) e o consumidor da fila de importações (`queue`).
 */
import { fazerBackup } from "./_plataforma/backup/backup";
import { criarApp, type AmbienteWorker } from "./_plataforma/http/app";
import { registrarRotina } from "./_plataforma/observabilidade/logger";
import { criarArmazenamentoR2 } from "./importacao/adapters/armazenamento-r2";
import { criarRepositorioRetencaoImportacoes } from "./importacao/adapters/repositorio-retencao-importacoes-d1";
import { consumirFilaImportacoes } from "./importacao/drivers/consumidor-fila";
import { apagarArquivosAntigos } from "./importacao/application/apagar-arquivos-antigos";
import { encerrarImportacoesPresas } from "./importacao/application/encerrar-importacoes-presas";
import { criarRepositorioRetencaoAcesso } from "./administracao/adapters/repositorio-retencao-acesso";
import { limparSolicitacoesAcessoAntigas } from "./administracao/application/limpar-solicitacoes-acesso-antigas";
import { gerarRecorrencias } from "./lancamentos/drivers/recorrencias";

const app = criarApp();

export default {
  fetch: app.fetch,
  async queue(lote: MessageBatch<unknown>, env: AmbienteWorker): Promise<void> {
    await consumirFilaImportacoes(lote, env);
  },
  // O primeiro argumento descreve o agendamento; há um só, então não é usado.
  async scheduled(_controle: unknown, env: AmbienteWorker): Promise<void> {
    try {
      await registrarRotina("backup", async () => {
        if (!env.DB || !env.ARQUIVOS) throw new Error();
        return fazerBackup(env.DB, env.ARQUIVOS);
      });
    } finally {
      // Uma rotina que falha não impede as outras.
      try {
        await registrarRotina("recorrencias", async () => {
          if (!env.DB) throw new Error();
          return gerarRecorrencias(env.DB);
        });
      } finally {
        try {
          await registrarRotina("retencao_acesso", async () => {
            if (!env.DB) throw new Error();
            const apagados = await limparSolicitacoesAcessoAntigas(
              criarRepositorioRetencaoAcesso(env.DB),
              () => new Date(),
            );
            return { apagados };
          });
        } finally {
          try {
            await registrarRotina("retencao_importacoes", async () => {
              if (!env.DB || !env.ARQUIVOS) throw new Error();
              return apagarArquivosAntigos(
                criarRepositorioRetencaoImportacoes(env.DB),
                criarArmazenamentoR2(env.ARQUIVOS),
                new Date(),
              );
            });
          } finally {
            await registrarRotina("importacoes_presas", async () => {
              if (!env.DB) throw new Error();
              return encerrarImportacoesPresas(criarRepositorioRetencaoImportacoes(env.DB), new Date());
            });
          }
        }
      }
    }
  },
};
