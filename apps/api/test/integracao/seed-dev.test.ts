/**
 * FFN-19 — Seed de desenvolvimento num D1 local. Roda o script como `pnpm db:seed` o roda (`node scripts/seed.ts`),
 * numa pasta temporária de persistência para não tocar no banco do desenvolvedor.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repoRoot = join(__dirname, "../../../..");
const wranglerJs = join(repoRoot, "node_modules", "wrangler", "bin", "wrangler.js");
const seedTs = join(repoRoot, "scripts", "seed.ts");
let persistTo: string;

function wrangler(...argumentos: string[]): string {
  return execFileSync(process.execPath, [wranglerJs, ...argumentos], {
    cwd: repoRoot,
    encoding: "utf-8",
  });
}

function consultar(sql: string): Array<Record<string, unknown>> {
  const saida = wrangler(
    "d1",
    "execute",
    "DB",
    "--local",
    `--persist-to=${persistTo}`,
    `--command=${sql}`,
    "--json",
  );
  const resultado = JSON.parse(saida) as Array<{ results: Array<Record<string, unknown>> }>;
  return resultado[0]?.results ?? [];
}

function rodarSeed(pasta: string, ambiente?: string) {
  const env = { ...process.env };
  delete env.ENVIRONMENT;
  if (ambiente !== undefined) env.ENVIRONMENT = ambiente;
  return spawnSync(process.execPath, [seedTs, `--persist-to=${pasta}`], {
    cwd: repoRoot,
    encoding: "utf-8",
    env,
  });
}

describe("FFN-19 — pnpm db:seed no D1 local", () => {
  beforeAll(() => {
    persistTo = mkdtempSync(join(tmpdir(), "ffn-d1-seed-"));
    wrangler("d1", "migrations", "apply", "DB", "--local", `--persist-to=${persistTo}`);
  }, 120_000);

  afterAll(() => {
    rmSync(persistTo, { recursive: true, force: true });
  }, 90_000);

  it("FFN-19: com ENVIRONMENT=production sai com erro e não toca no banco", () => {
    const pastaIntocada = mkdtempSync(join(tmpdir(), "ffn-d1-seed-prod-"));
    try {
      const execucao = rodarSeed(pastaIntocada, "production");

      expect(execucao.status).toBe(1);
      expect(execucao.stderr).toMatch(/produção/);
      expect(readdirSync(pastaIntocada)).toEqual([]);
    } finally {
      rmSync(pastaIntocada, { recursive: true, force: true });
    }
  }, 90_000);

  it("FFN-19: cria família, 3 adultos, 1 criança e as flags, todos com o mesmo familia_id", () => {
    const execucao = rodarSeed(persistTo);
    expect(execucao.stderr).toBe("");
    expect(execucao.status).toBe(0);

    const familiasCriadas = consultar("SELECT id, nome, criada_em FROM familias");
    expect(familiasCriadas).toEqual([
      expect.objectContaining({ nome: "Família Exemplo" }) as unknown,
    ]);
    const familiaId = familiasCriadas[0]?.id;

    expect(consultar("SELECT papel, familia_id, ativo FROM usuarios ORDER BY papel")).toEqual([
      { papel: "administrador", familia_id: familiaId, ativo: 1 },
      { papel: "adulto", familia_id: familiaId, ativo: 1 },
      { papel: "adulto", familia_id: familiaId, ativo: 1 },
      { papel: "filho", familia_id: familiaId, ativo: 1 },
    ]);
    expect(consultar("SELECT chave, familia_id, ligada FROM feature_flags ORDER BY chave")).toEqual(
      [
        { chave: "help_center_enabled", familia_id: familiaId, ligada: 1 },
        { chave: "sugestoes_enabled", familia_id: familiaId, ligada: 0 },
      ],
    );
  }, 120_000);

  it("FFN-19: reexecução não duplica nem sobrescreve alterações locais", () => {
    consultar("UPDATE feature_flags SET ligada=1 WHERE chave='sugestoes_enabled'");

    const execucao = rodarSeed(persistTo);

    expect(execucao.status).toBe(0);
    expect(
      consultar(
        "SELECT (SELECT COUNT(*) FROM familias) AS familias, (SELECT COUNT(*) FROM usuarios) AS usuarios, (SELECT COUNT(*) FROM feature_flags) AS flags",
      ),
    ).toEqual([{ familias: 1, usuarios: 4, flags: 2 }]);
    expect(consultar("SELECT ligada FROM feature_flags WHERE chave='sugestoes_enabled'")).toEqual([
      { ligada: 1 },
    ]);
  }, 120_000);
});
