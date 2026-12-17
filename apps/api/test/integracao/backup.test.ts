/** FFN-RNF-003 / FFN-ADR-002 — cópia diária do banco no R2 (T-003.18). */
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { gerarSqlDeRestauracao } from "../../../../scripts/restaurar-backup";
import { fazerBackup, type Backup } from "../../src/_plataforma/backup/backup";
import worker from "../../src/index";
import { criarD1DeTeste } from "../fixtures/d1";

// 3h da manhã de 31/03 em São Paulo.
const AGORA = new Date("2026-03-31T06:00:00.000Z");
const DESCRICAO = 'Pão d\'água; "integral"\nsegunda linha';

let db: D1Database;
let arquivos: R2Bucket;
let encerrar: () => Promise<void>;

const chaves = async () => (await arquivos.list()).objects.map((objeto) => objeto.key).sort();

const ler = async (chave: string) => (await arquivos.get(chave))!.json<Backup>();

const contagens = async () => {
  const resultado: Record<string, number> = {};
  for (const tabela of ["familias", "usuarios", "contas", "categorias", "lancamentos"]) {
    const linha = await db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).first<{ n: number }>();
    resultado[tabela] = linha?.n ?? 0;
  }
  return resultado;
};

const LIMPAR = [
  "DELETE FROM lancamentos",
  "DELETE FROM categorias",
  "DELETE FROM contas",
  "DELETE FROM usuarios",
  "DELETE FROM familias",
];

beforeAll(async () => {
  ({ db, arquivos, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const anteriores = await chaves();
  if (anteriores.length > 0) await arquivos.delete(anteriores);
  await db.batch(
    [
      ...LIMPAR,
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO usuarios VALUES ('u1', 'fam-a', 'Ana', 'ana@example.com', 'adulto', 1, '2026-01-01')",
      "INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', NULL, NULL, -150, NULL, '2026-01-01')",
      // Mãe e filha: a restauração precisa respeitar a referência entre categorias.
      "INSERT INTO categorias VALUES ('k1', 'fam-a', 'Alimentação', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('k0', 'fam-a', 'Mercado', 'k1', 'despesa', NULL)",
    ].map((sql) => db.prepare(sql)),
  );
  await db
    .prepare(
      `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
         descricao_busca, valor_centavos, vencimento, criado_por, criado_em, atualizado_em)
       VALUES ('l1', 'fam-a', 'despesa', 'previsto', 'c1', 'k0', ?, 'x', 100, '2026-03-31', 'u1',
         '2026-01-01', '2026-01-01')`,
    )
    .bind(DESCRICAO)
    .run();
});

describe("FFN-RNF-003 — cópia diária", () => {
  it("FFN-RNF-003: grava um arquivo do dia com todas as tabelas", async () => {
    await fazerBackup(db, arquivos, AGORA);

    expect(await chaves()).toEqual(["backups/2026-03-31.json"]);
    const backup = await ler("backups/2026-03-31.json");
    expect(backup.geradoEm).toBe(AGORA.toISOString());
    const { results } = await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND substr(name, 1, 4) <> '_cf_' AND substr(name, 1, 7) <> 'sqlite_'",
      )
      .all<{ name: string }>();
    expect(backup.tabelas.map((t) => t.nome).sort()).toEqual(results.map((r) => r.name).sort());
    expect(backup.tabelas.find((t) => t.nome === "lancamentos")?.linhas).toMatchObject([
      { id: "l1", descricao: DESCRICAO, pago_em: null },
    ]);
  });

  it("FFN-RNF-003: repetir no mesmo dia substitui o arquivo", async () => {
    await fazerBackup(db, arquivos, AGORA);
    await fazerBackup(db, arquivos, AGORA);

    expect(await chaves()).toEqual(["backups/2026-03-31.json"]);
  });

  it("FFN-RNF-003: apaga as cópias com mais de 30 dias e não mexe no resto", async () => {
    for (const chave of [
      "backups/2026-02-28.json",
      "backups/2026-03-01.json",
      "backups/2026-03-30.json",
      "anexos/fam-a/l1/a1",
    ]) {
      await arquivos.put(chave, "{}");
    }

    await fazerBackup(db, arquivos, AGORA);

    expect(await chaves()).toEqual([
      "anexos/fam-a/l1/a1",
      "backups/2026-03-01.json",
      "backups/2026-03-30.json",
      "backups/2026-03-31.json",
    ]);
  });

  it("FFN-RNF-003: o arquivo restaurado devolve as mesmas contagens e textos", async () => {
    const antes = await contagens();
    await fazerBackup(db, arquivos, AGORA);
    const backup = await ler("backups/2026-03-31.json");
    await db.batch(LIMPAR.map((sql) => db.prepare(sql)));

    await db.batch(gerarSqlDeRestauracao(backup).map((sql) => db.prepare(sql)));

    expect(await contagens()).toEqual(antes);
    const linha = await db
      .prepare("SELECT descricao, pago_em FROM lancamentos")
      .first<{ descricao: string; pago_em: string | null }>();
    expect(linha).toEqual({ descricao: DESCRICAO, pago_em: null });
  });
});

describe("FFN-16 — restauração", () => {
  it("FFN-16: nome de tabela ou coluna adulterado é recusado", () => {
    const adulterada = (nome: string, coluna: string) => () =>
      gerarSqlDeRestauracao({ tabelas: [{ nome, linhas: [{ [coluna]: 1 }] }] });

    expect(adulterada("contas; DROP TABLE contas", "id")).toThrow("inválido");
    expect(adulterada("contas", "id) VALUES (1); --")).toThrow("inválido");
  });
});

describe("FFN-ADR-002 — Cron", () => {
  it("FFN-ADR-002: o agendamento faz a cópia e o log só traz contagens", async () => {
    const linhas: string[] = [];
    const espiao = vi.spyOn(console, "log").mockImplementation((texto: string) => {
      linhas.push(texto);
    });

    await worker.scheduled(undefined, { DB: db, ARQUIVOS: arquivos });
    espiao.mockRestore();

    expect(await chaves()).toHaveLength(1);
    expect(Object.keys(JSON.parse(linhas[0] ?? "{}") as object).sort()).toEqual([
      "apagados",
      "duracao_ms",
      "linhas",
      "rotina",
      "tabelas",
    ]);
  });

  it("FFN-ADR-002: sem o armazenamento, falha em vez de fingir que copiou", async () => {
    const espiao = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(worker.scheduled(undefined, { DB: db })).rejects.toThrow();

    expect(espiao).toHaveBeenCalledWith(JSON.stringify({ rotina: "backup", erro: "Error" }));
    espiao.mockRestore();
  });
});
