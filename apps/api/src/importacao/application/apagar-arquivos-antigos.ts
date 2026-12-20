/** FFN-T04-CA-17 / mini-RIPD da T04 — o arquivo bruto do extrato não fica além de 13 meses. */
import type { ArmazenamentoArquivos, RepositorioRetencaoImportacoes } from "./portas";

export const RETENCAO_MESES = 13;
export const LOTE_RETENCAO = 100;

export type ResultadoRetencao = { apagados: number; falhas: number };

/** Subtrai meses de calendário em UTC; se o dia não existir no mês de destino, usa o último dia dele. */
function subtrairMeses(data: Date, meses: number): Date {
  const resultado = new Date(data);
  resultado.setUTCDate(1);
  resultado.setUTCMonth(resultado.getUTCMonth() - meses);
  const ultimoDia = new Date(
    Date.UTC(resultado.getUTCFullYear(), resultado.getUTCMonth() + 1, 0),
  ).getUTCDate();
  resultado.setUTCDate(Math.min(data.getUTCDate(), ultimoDia));
  return resultado;
}

/**
 * Um item que falha sempre (chave fora do prefixo, erro permanente do R2) fica no início da
 * fila; com 100 ou mais deles o lote não avança. Risco aceito (FFN-B-067): a contagem
 * `falhas` no log do Cron é o aviso.
 */
export async function apagarArquivosAntigos(
  repositorio: RepositorioRetencaoImportacoes,
  armazenamento: Pick<ArmazenamentoArquivos, "apagar">,
  agora: Date,
): Promise<ResultadoRetencao> {
  const itens = await repositorio.listarComArquivoAntesDe(
    subtrairMeses(agora, RETENCAO_MESES).toISOString(),
    LOTE_RETENCAO,
  );

  let apagados = 0;
  let falhas = 0;
  for (const { id, familiaId, chaveR2 } of itens) {
    // Defesa: a chave vem do banco, mas só se apaga o que pertence à própria família.
    if (!chaveR2.startsWith(`extratos/${familiaId}/`)) {
      falhas += 1;
      continue;
    }
    try {
      // R2 primeiro: se falhar, a chave fica e a próxima execução tenta de novo.
      await armazenamento.apagar(chaveR2);
      await repositorio.anularChave(familiaId, id);
      apagados += 1;
    } catch {
      falhas += 1;
    }
  }
  return { apagados, falhas };
}
