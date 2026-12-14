/**
 * FFN-16 (RB-06) — transforma uma cópia diária (JSON do R2) em SQL. Não toca em banco
 * nenhum: o arquivo gerado é aplicado depois, num D1 vazio que já recebeu as migrations.
 *
 * Uso: node scripts/restaurar-backup.ts <copia.json> <saida.sql>
 *
 * Executado direto pelo Node: só sintaxe TypeScript apagável e imports `node:`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

interface Copia {
  tabelas: { nome: string; linhas: Record<string, unknown>[] }[];
}

function literal(valor: unknown): string {
  if (valor === null) return "NULL";
  if (typeof valor === "number") return String(valor);
  if (typeof valor === "string") return `'${valor.replaceAll("'", "''")}'`;
  throw new Error("A cópia tem um valor que não é texto, número nem vazio.");
}

/** Nome de tabela ou coluna: vem do arquivo e entra no SQL, por isso é conferido. */
function nomeSql(nome: string): string {
  if (/^[a-z_][a-z0-9_]*$/.test(nome)) return `"${nome}"`;
  throw new Error("A cópia tem um nome de tabela ou coluna inválido.");
}

export function gerarSqlDeRestauracao({ tabelas }: Copia): string[] {
  return [
    // As referências só são conferidas no fim, então a ordem das linhas não importa.
    "PRAGMA defer_foreign_keys = TRUE",
    ...tabelas
      // O controle das migrations é do banco de destino.
      .filter((tabela) => tabela.nome !== "d1_migrations")
      .flatMap(({ nome, linhas }) =>
        linhas.map((linha) => {
          const colunas = Object.keys(linha).map(nomeSql).join(", ");
          const valores = Object.values(linha).map(literal).join(", ");
          return `INSERT INTO ${nomeSql(nome)} (${colunas}) VALUES (${valores})`;
        }),
      ),
  ];
}

const chamadoDireto =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (chamadoDireto) {
  const [copia, saida] = process.argv.slice(2);
  if (copia === undefined || saida === undefined) {
    console.error("Uso: node scripts/restaurar-backup.ts <copia.json> <saida.sql>");
    process.exitCode = 1;
  } else {
    const comandos = gerarSqlDeRestauracao(JSON.parse(readFileSync(copia, "utf-8")) as Copia);
    writeFileSync(saida, comandos.map((comando) => `${comando};\n`).join(""), "utf-8");
    console.log(`SQL gerado com ${comandos.length - 1} linhas; nenhum banco foi alterado.`);
  }
}
