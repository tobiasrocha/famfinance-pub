/** FFN-T04-CA-01, 02, 03, 06, 08, 15 e 16 — processar a importação com D1 e R2 de verdade (FFN-B-066). */
import { readFileSync } from "node:fs";

import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarArmazenamentoR2 } from "../../src/importacao/adapters/armazenamento-r2";
import { criarRepositorioProcessamentoImportacoes } from "../../src/importacao/adapters/repositorio-processamento-importacoes-d1";
import { processarImportacao } from "../../src/importacao/application/processar-importacao";
import { lerExtrato } from "../../src/importacao/index";
import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let arquivos: R2Bucket;
let encerrar: () => Promise<void>;

const sql = (t: string) => db.prepare(t);
const fixture = (nome: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/extratos/${nome}`, import.meta.url)));

const processar = (importacaoId: string, familiaId = "fam-a") =>
  processarImportacao(
    { importacaoId, familiaId },
    {
      importacoes: criarRepositorioProcessamentoImportacoes(db),
      arquivos: criarArmazenamentoR2(arquivos),
    },
  );

async function receber(id: string, formato: string, conteudo: Uint8Array, familia = "fam-a") {
  const chave = `extratos/${familia}/${id}`;
  await arquivos.put(chave, conteudo);
  await sql(
    `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, criada_em)
     VALUES (?, ?, ?, 'caixa', ?, ?, 'h', 'recebida', '2026-03-05T00:00:00.000Z')`,
  )
    .bind(id, familia, familia === "fam-a" ? "c1" : "c-b", formato, chave)
    .run();
}

const importacao = async (id: string) =>
  await sql("SELECT status, total_linhas, novas, duplicadas, erros_json FROM importacoes WHERE id = ?")
    .bind(id)
    .first<{
      status: string;
      total_linhas: number | null;
      novas: number | null;
      duplicadas: number | null;
      erros_json: string | null;
    }>();
const transacoes = async () =>
  (await sql("SELECT * FROM transacoes_importadas ORDER BY data, valor_centavos").all()).results;

beforeAll(async () => {
  ({ db, arquivos, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  for (const o of (await arquivos.list({ prefix: "extratos/" })).objects) await arquivos.delete(o.key);
  await db.batch([
    sql("DELETE FROM transacoes_importadas"),
    sql("DELETE FROM importacoes"),
    sql("DELETE FROM contas"),
    sql("DELETE FROM familias"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'B', '2026-01-01')"),
    sql("INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')"),
    sql("INSERT INTO contas VALUES ('c-b', 'fam-b', 'Conta B', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')"),
  ]);
});

describe("FFN-T04-CA-01 — importar", () => {
  it("FFN-T04-CA-01: as transações entram como novas, na conta e na família da importação", async () => {
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));

    expect(await processar("i1")).toBe("concluida");

    expect(await importacao("i1")).toMatchObject({ status: "concluida", total_linhas: 4, novas: 4, duplicadas: 0 });
    const linhas = await transacoes();
    expect(linhas).toHaveLength(4);
    expect(linhas.every((l) => l.status === "nova" && l.familia_id === "fam-a" && l.conta_id === "c1")).toBe(true);
    expect(linhas.every((l) => l.importacao_id === "i1")).toBe(true);
  });
});

describe("FFN-T04-CA-02 — reimportar não duplica", () => {
  it("FFN-T04-CA-02: o mesmo arquivo enviado de novo dá 0 novas e todas duplicadas", async () => {
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));
    await receber("i2", "ofx", fixture("caixa-ficticio.ofx"));

    await processar("i1");
    await processar("i2");

    expect(await importacao("i2")).toMatchObject({ status: "concluida", total_linhas: 4, novas: 0, duplicadas: 4 });
    expect(await transacoes()).toHaveLength(4);
  });
});

describe("FFN-T04-CA-06 — três formatos, mesmo resultado", () => {
  it("FFN-T04-CA-06: importar OFC e TXT depois do OFX resulta em 0 novas", async () => {
    await receber("i-ofx", "ofx", fixture("caixa-ficticio.ofx"));
    await receber("i-ofc", "ofc", fixture("caixa-ficticio.ofc"));
    await receber("i-txt", "txt", fixture("caixa-ficticio.txt"));

    await processar("i-ofx");
    await processar("i-ofc");
    await processar("i-txt");

    expect(await importacao("i-ofc")).toMatchObject({ novas: 0, duplicadas: 4 });
    expect(await importacao("i-txt")).toMatchObject({ novas: 0, duplicadas: 4 });
    expect(await transacoes()).toHaveLength(4);
  });
});

describe("FFN-T04-CA-03 — dados sensíveis", () => {
  it("FFN-T04-CA-03: nenhuma tabela guarda o CPF nem o número completo da conta", async () => {
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));
    await processar("i1");

    const tudo = JSON.stringify([
      await transacoes(),
      (await sql("SELECT * FROM importacoes").all()).results,
    ]);
    expect(tudo).not.toMatch(/123\.456\.789-09|12345678909|0000000012345/);
  });
});

describe("FFN-T04-CA-08 — documento repetido não é duplicidade", () => {
  it("FFN-T04-CA-08: o arquivo tem documento repetido com dados diferentes e todas as linhas entram", async () => {
    const lido = lerExtrato("ofx", fixture("caixa-ficticio.ofx"));
    if (!lido.ok) throw new Error("esperava leitura ok");
    const documentos = lido.extrato.transacoes.map((t) => t.documento);
    expect(new Set(documentos).size).toBeLessThan(documentos.length);
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));

    await processar("i1");

    expect((await importacao("i1"))?.novas).toBe(documentos.length);
  });
});

describe("FFN-T04-CA-15 — falha de leitura", () => {
  it("FFN-T04-CA-15: arquivo ilegível vira erro, sem transação e com erros só de linha e motivo", async () => {
    await receber("i1", "ofx", new TextEncoder().encode("lixo com CPF 123.456.789-09"));

    expect(await processar("i1")).toBe("erro");

    const linha = await importacao("i1");
    expect(linha).toMatchObject({ status: "erro", total_linhas: null });
    const erros = JSON.parse(linha?.erros_json ?? "[]") as Record<string, unknown>[];
    expect(erros.length).toBeGreaterThan(0);
    expect(erros.every((e) => Object.keys(e).sort().join() === "linha,motivo")).toBe(true);
    expect(linha?.erros_json).not.toContain("123.456");
    expect(await transacoes()).toEqual([]);
  });
});

describe("FFN-T04-CA-16 — mensagem repetida", () => {
  it("FFN-T04-CA-16: a mesma mensagem de novo é ignorada e as contagens não mudam", async () => {
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));
    await processar("i1");
    const antes = await importacao("i1");

    expect(await processar("i1")).toBe("ignorada");

    expect(await importacao("i1")).toEqual(antes);
    expect(await transacoes()).toHaveLength(4);
  });

  it("FFN-T04-CA-16: repetir depois de uma queda, com a gravação já feita, dá a mesma contagem", async () => {
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));
    await processar("i1");
    await sql("UPDATE importacoes SET status = 'processando', total_linhas = NULL, novas = NULL, duplicadas = NULL").run();

    expect(await processar("i1")).toBe("concluida");

    expect(await importacao("i1")).toMatchObject({ status: "concluida", total_linhas: 4, novas: 4, duplicadas: 0 });
    expect(await transacoes()).toHaveLength(4);
  });

  it("FFN-T04-CA-16: mensagem com a família errada não toca a importação de outra família", async () => {
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));

    expect(await processar("i1", "fam-b")).toBe("ignorada");

    expect((await importacao("i1"))?.status).toBe("recebida");
    expect(await transacoes()).toEqual([]);
  });

  it("FFN-T04-CA-16: uma entrega tardia não reabre nem sobrescreve importação já resolvida", async () => {
    await receber("i1", "ofx", fixture("caixa-ficticio.ofx"));
    await processar("i1");
    const repo = criarRepositorioProcessamentoImportacoes(db);

    await repo.marcarErro("fam-a", "i1", [{ linha: 0, motivo: "Falha ao processar." }]);
    expect(await importacao("i1")).toMatchObject({ status: "concluida", total_linhas: 4, novas: 4, erros_json: null });

    await sql("UPDATE importacoes SET status = 'erro', total_linhas = NULL, novas = NULL, duplicadas = NULL").run();
    await repo.concluir("fam-a", "i1", 4);
    expect(await importacao("i1")).toMatchObject({ status: "erro", total_linhas: null });
  });
});
