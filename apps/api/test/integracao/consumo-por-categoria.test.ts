/** FFN-T06-CA-04 — o consumo do orçamento é só de despesas pagas no mês (B-026.2). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarConsumoPorCategoria } from "../../src/lancamentos/index";
import { criarD1DeTeste } from "../fixtures/d1";

let db: D1Database;
let encerrar: () => Promise<void>;
let sequencia = 0;

interface Dados {
  familia?: string;
  tipo?: "despesa" | "receita";
  estado?: "previsto" | "pago" | "conciliado" | "cancelado";
  categoria?: string | null;
  valor: number;
  juros?: number;
  pagoEm?: string | null;
}

const lancar = ({
  familia = "fam-a",
  tipo = "despesa",
  estado = "pago",
  categoria = "mercado",
  valor,
  juros = 0,
  pagoEm = "2026-12-10",
}: Dados) =>
  db
    .prepare(
      `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id, descricao,
         descricao_busca, valor_centavos, juros_desconto_centavos, vencimento, pago_em, criado_por,
         criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, 'cc', ?, 'x', 'x', ?, ?, '2026-12-01', ?, 'u', '2026-01-01', '2026-01-01')`,
    )
    .bind(`l-${++sequencia}`, familia, tipo, estado, categoria, valor, juros, pagoEm)
    .run();

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  await db.batch(
    [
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
      "INSERT INTO categorias VALUES ('salario', 'fam-a', 'Salário', NULL, 'receita', NULL)",
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T06-CA-04 — consumo é só de despesas pagas no mês", () => {
  it("FFN-T06-CA-04: soma pagas e conciliadas do mês; previsto, cancelado, receita e outro mês ficam de fora", async () => {
    await lancar({ valor: 120_000 });
    await lancar({ valor: 30_000, estado: "conciliado", pagoEm: "2026-12-31" });
    await lancar({ valor: 30_000, estado: "previsto", pagoEm: null });
    await lancar({ valor: 40_000, pagoEm: "2026-11-30" });
    await lancar({ valor: 50_000, estado: "cancelado" });
    await lancar({ valor: 60_000, tipo: "receita", categoria: "salario" });
    await lancar({ valor: 7_000, categoria: "lazer" });
    await lancar({ valor: 9_999, categoria: null });

    const consumo = await criarConsumoPorCategoria(db).doMes("fam-a", "2026-12");

    expect(Object.fromEntries(consumo)).toEqual({ mercado: 150_000, lazer: 7_000 });
  });

  it("FFN-T06-CA-04: juros e desconto entram no valor e outra família fica de fora", async () => {
    await lancar({ valor: 10_000, juros: 500 });
    await lancar({ valor: 8_000, juros: -300 });
    await lancar({ valor: 99_999, familia: "fam-b" });

    const consumo = await criarConsumoPorCategoria(db).doMes("fam-a", "2026-12");

    expect(consumo.get("mercado")).toBe(18_200);
    expect((await criarConsumoPorCategoria(db).doMes("fam-a", "2026-01")).size).toBe(0);
  });
});
