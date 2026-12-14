/**
 * FFN-15 — Gera o wrangler.toml a partir de wrangler.toml.example (B-040, FFN-ADR-017).
 *
 * Uso: `node scripts/gerar-wrangler-toml.ts [--ficticio]`. Sem a opção, os cinco
 * valores de produção vêm do ambiente (secrets do ambiente `production` no CD).
 * Com `--ficticio`, usa valores de exemplo (CI e desenvolvimento local).
 * Falha fechada: nenhuma mensagem traz valor, só o nome do marcador.
 *
 * Executado direto pelo Node (remoção de tipos nativa, Node >= 22.18): use apenas
 * sintaxe TypeScript apagável e imports de módulos `node:`.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const MARCADORES = [
  "FFN_ADMIN_BOOTSTRAP_EMAIL",
  "FFN_ACCESS_AUD",
  "FFN_ACCESS_TEAM_DOMAIN",
  "FFN_D1_DATABASE_ID",
  "FFN_APP_HOST",
] as const;

export const VALORES_FICTICIOS: Readonly<Record<string, string>> = {
  FFN_ADMIN_BOOTSTRAP_EMAIL: "admin@example.com",
  FFN_ACCESS_AUD: "aud-ficticio",
  FFN_ACCESS_TEAM_DOMAIN: "exemplo.cloudflareaccess.com",
  FFN_D1_DATABASE_ID: "00000000-0000-0000-0000-000000000000",
  FFN_APP_HOST: "app.example.com",
};

const MARCADOR = /\$\{([A-Za-z0-9_]*)\}/g;

// Aspas, barra e caracteres de controle (inclusive quebra de linha) quebram uma string TOML.
const quebraToml = (valor: string): boolean =>
  [...valor].some((c) => {
    const codigo = c.codePointAt(0) as number;
    return c === '"' || c === "\\" || codigo < 0x20 || codigo === 0x7f;
  });

export function gerarWranglerToml(
  modelo: string,
  valores: Readonly<Record<string, string | undefined>>,
): string {
  if (modelo.includes("PREENCHER")) {
    throw new Error("O modelo ainda tem o marcador PREENCHER.");
  }
  const desconhecidos = new Set<string>();
  for (const [, nome] of modelo.matchAll(MARCADOR)) {
    if (!(MARCADORES as readonly string[]).includes(nome as string))
      desconhecidos.add(nome as string);
  }
  if (desconhecidos.size > 0) {
    throw new Error(`Marcador desconhecido no modelo: ${[...desconhecidos].join(", ")}.`);
  }
  const invalidos = MARCADORES.filter((nome) => {
    const valor = valores[nome];
    return (
      valor === undefined || valor.trim() === "" || valor !== valor.trim() || quebraToml(valor)
    );
  });
  if (invalidos.length > 0) {
    throw new Error(`Valor ausente, em branco ou inválido para: ${invalidos.join(", ")}.`);
  }
  // Troca por função: um valor com `$&` ou `$1` entra literal.
  const saida = modelo.replace(MARCADOR, (_, nome: string) => valores[nome] as string);
  if (saida.includes("${")) throw new Error("Sobrou marcador sem troca no arquivo gerado.");
  return saida;
}

export function executar(
  raiz: string,
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): { codigo: number; mensagem: string } {
  try {
    const ficticio = argv.includes("--ficticio");
    const destino = join(raiz, "wrangler.toml");
    // Sem isto, `--ficticio` apagaria em silêncio o wrangler.toml real de quem desenvolve.
    if (ficticio && env["CI"] === undefined && existsSync(destino)) {
      return { codigo: 1, mensagem: "wrangler.toml já existe; apague-o antes de usar --ficticio." };
    }
    const modelo = readFileSync(join(raiz, "wrangler.toml.example"), "utf-8");
    writeFileSync(destino, gerarWranglerToml(modelo, ficticio ? VALORES_FICTICIOS : env), "utf-8");
    return {
      codigo: 0,
      mensagem: `wrangler.toml gerado (${ficticio ? "valores fictícios" : "valores do ambiente"}).`,
    };
  } catch (erro) {
    return { codigo: 1, mensagem: erro instanceof Error ? erro.message : "Erro desconhecido." };
  }
}

const chamadoDireto =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (chamadoDireto) {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
  const { codigo, mensagem } = executar(raiz, process.argv.slice(2), process.env);
  (codigo === 0 ? console.log : console.error)(mensagem);
  process.exitCode = codigo;
}
