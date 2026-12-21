/** FFN-T04-CA-01, 02, 15 e 16 — lê o arquivo guardado e grava as transações novas (FFN-B-066). */
import { chavesDoExtrato } from "../domain/chave-duplicidade";
import type { MensagemImportacao } from "../domain/importacao";
import { lerExtrato } from "../domain/ler-extrato";
import type { ErroDeLinha } from "../domain/transacao-extrato";

import type { ArmazenamentoArquivos, RepositorioProcessamentoImportacoes } from "./portas";

const erroFixo = (motivo: string): ErroDeLinha[] => [{ linha: 0, motivo }];

export async function processarImportacao(
  { importacaoId, familiaId }: MensagemImportacao,
  deps: {
    importacoes: RepositorioProcessamentoImportacoes;
    arquivos: Pick<ArmazenamentoArquivos, "ler">;
  },
): Promise<"concluida" | "erro" | "ignorada"> {
  const { importacoes } = deps;
  const importacao = await importacoes.reivindicar(familiaId, importacaoId);
  if (!importacao) return "ignorada";

  const falhar = async (erros: ErroDeLinha[]) => {
    await importacoes.marcarErro(familiaId, importacaoId, erros);
    return "erro" as const;
  };

  // Defesa em profundidade: a chave sai do banco, mas nunca se lê arquivo de outra família.
  if (!importacao.chaveR2.startsWith(`extratos/${familiaId}/`)) {
    return falhar(erroFixo("Arquivo não encontrado."));
  }
  const bytes = await deps.arquivos.ler(importacao.chaveR2);
  if (!bytes) return falhar(erroFixo("Arquivo não encontrado."));

  const leitura = lerExtrato(importacao.formato, bytes);
  if (!leitura.ok) return falhar(leitura.erros);

  const { transacoes } = leitura.extrato;
  const chaves = await chavesDoExtrato(importacao.contaId, transacoes);
  const linhas = transacoes.map((t, i) => ({ ...t, chave: chaves[i] as string }));
  await importacoes.gravarTransacoes(familiaId, importacaoId, importacao.contaId, linhas);
  await importacoes.concluir(familiaId, importacaoId, linhas.length);
  return "concluida";
}
