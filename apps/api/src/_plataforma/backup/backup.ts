/**
 * FFN-RNF-003 — cópia diária do banco inteiro no R2, em JSON, guardada por 30 dias.
 * O próprio Worker lê as tabelas: não há token de API envolvido.
 */
import { hojeEmSaoPaulo, somarDias } from "@famfinance/core";

const PASTA = "backups/";
const DIAS_GUARDADOS = 30;

export interface Backup {
  geradoEm: string;
  /** Na ordem em que as tabelas foram criadas. */
  tabelas: { nome: string; linhas: Record<string, unknown>[] }[];
}

const chaveDoDia = (dia: string) => `${PASTA}${dia}.json`;

export async function fazerBackup(d1: D1Database, arquivos: R2Bucket, agora: Date = new Date()) {
  const { results } = await d1
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND substr(name, 1, 4) <> '_cf_' AND substr(name, 1, 7) <> 'sqlite_'
       ORDER BY rowid`,
    )
    .all<{ name: string }>();
  // Num lote só, as tabelas saem do mesmo instante do banco.
  const conteudo = await d1.batch<Record<string, unknown>>(
    results.map(({ name }) => d1.prepare(`SELECT * FROM "${name}"`)),
  );
  const backup: Backup = {
    geradoEm: agora.toISOString(),
    tabelas: results.map(({ name }, i) => ({ nome: name, linhas: conteudo[i]?.results ?? [] })),
  };

  const hoje = hojeEmSaoPaulo(agora);
  await arquivos.put(chaveDoDia(hoje), JSON.stringify(backup), {
    httpMetadata: { contentType: "application/json" },
  });

  // Só depois de gravar a nova. As datas ISO se comparam como texto.
  const limite = chaveDoDia(somarDias(hoje, -DIAS_GUARDADOS));
  const { objects } = await arquivos.list({ prefix: PASTA });
  const vencidas = objects.map((objeto) => objeto.key).filter((chave) => chave < limite);
  if (vencidas.length > 0) await arquivos.delete(vencidas);

  return {
    tabelas: backup.tabelas.length,
    linhas: backup.tabelas.reduce((total, tabela) => total + tabela.linhas.length, 0),
    apagados: vencidas.length,
  };
}
