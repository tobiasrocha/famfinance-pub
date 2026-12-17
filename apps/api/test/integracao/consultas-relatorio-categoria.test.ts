/** Contratos das consultas que alimentam o relatório por categoria (FFN-B-043). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarConsultaCategorias } from "../../src/administracao/index";
import { criarConsultaOrcamento } from "../../src/orcamento/index";
import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  await db.batch(
    [
      "DELETE FROM orcamentos",
      "DELETE FROM lancamentos",
      "DELETE FROM categorias",
      "DELETE FROM contas",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'B', '2026-01-01')",
      "INSERT INTO usuarios VALUES ('u', 'fam-a', 'u', 'u@example.com', 'adulto', 1, '2026-01-01')",
      "INSERT INTO contas VALUES ('cc', 'fam-a', 'cc', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
      "INSERT INTO categorias VALUES ('mercado', 'fam-a', 'Mercado', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('lazer', 'fam-a', 'Lazer', NULL, 'despesa', NULL)",
      "INSERT INTO categorias VALUES ('antiga', 'fam-a', 'Antiga', NULL, 'despesa', '2026-06-01')",
      "INSERT INTO categorias VALUES ('mercado-b', 'fam-b', 'Mercado', NULL, 'despesa', NULL)",
      "INSERT INTO orcamentos VALUES ('o1', 'fam-a', 'mercado', '2026-12', 150000)",
      "INSERT INTO orcamentos VALUES ('o2', 'fam-b', 'mercado-b', '2026-12', 999)",
      `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
         descricao_busca, valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por,
         criado_em, atualizado_em)
       VALUES ('p1', 'fam-a', 'despesa', 'pago', 'cc', 'lazer', 'x', 'x', 5000, 0, '2026-12-02',
         '2026-12-02', 'u', '2026-01-01', '2026-01-01')`,
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-B-043 — consultas entre módulos", () => {
  it("FFN-B-043: categorias.porId devolve também o nome", async () => {
    const mapa = await criarConsultaCategorias(db).porId("fam-a");
    expect(mapa.get("mercado")).toEqual({ nome: "Mercado", tipo: "despesa", arquivada: false });
    expect(mapa.get("antiga")?.arquivada).toBe(true);
  });

  it("FFN-B-043: orcamento.doMes junta limite e consumo só da família", async () => {
    const itens = await criarConsultaOrcamento(db).doMes("fam-a", "2026-12");
    expect(itens).toEqual([
      { categoriaId: "lazer", limiteCentavos: null, consumoCentavos: 5_000 },
      { categoriaId: "mercado", limiteCentavos: 150_000, consumoCentavos: 0 },
    ]);
  });
});
