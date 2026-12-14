/** D1 local em memória, com as migrations aplicadas, para testes de integração. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";

const repoRoot = join(__dirname, "../../../..");

export async function criarD1DeTeste(): Promise<{
  db: D1Database;
  /** R2 local, também em memória. */
  arquivos: R2Bucket;
  encerrar: () => Promise<void>;
}> {
  const proxy = await getPlatformProxy<{ DB: D1Database; ARQUIVOS: R2Bucket }>({
    configPath: join(repoRoot, "wrangler.toml"),
    persist: false,
    envFiles: [],
  });
  const db = proxy.env.DB;
  const pasta = join(repoRoot, "migrations");
  const migrations = readdirSync(pasta)
    .filter((arquivo) => arquivo.endsWith(".sql"))
    .sort()
    .map((arquivo) => readFileSync(join(pasta, arquivo), "utf-8"));
  const comandos = migrations
    .join("\n")
    .replace(/--.*$/gm, "")
    .split(";")
    .map((comando) => comando.trim())
    .filter(Boolean);
  for (const comando of comandos) await db.prepare(comando).run();

  return { db, arquivos: proxy.env.ARQUIVOS, encerrar: () => proxy.dispose() };
}
