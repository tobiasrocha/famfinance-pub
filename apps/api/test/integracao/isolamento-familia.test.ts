/**
 * FFN-ADR-007 / FFN-08 — nenhuma rota deixa a família B ler ou escrever dados da
 * família A.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

/** Toda rota da API precisa de um caso neste arquivo. */
const ROTAS_COBERTAS = [
  "GET /api/v1/saude", // pública e sem dados
  "GET /api/v1/eu",
  "POST /api/v1/acesso/solicitacoes", // membros recebem 403 (solicitacao-acesso.test.ts)
  "GET /api/v1/acesso/solicitacoes", // só a própria família (decisao-acesso.test.ts)
  "POST /api/v1/acesso/solicitacoes/:id/decisao", // outra família: 404 (decisao-acesso.test.ts)
  "GET /api/v1/membros",
  "POST /api/v1/membros",
  "PATCH /api/v1/membros/:id",
  "GET /api/v1/auditoria",
  "GET /api/v1/flags",
  "PUT /api/v1/flags/:chave",
  "GET /api/v1/ajuda/artigos", // conteúdo igual para todas as famílias
  "GET /api/v1/ajuda/artigos/:slug{.+}",
  "POST /api/v1/ajuda/feedback",
  "GET /api/v1/contas",
  "POST /api/v1/contas",
  "PATCH /api/v1/contas/:id",
  "GET /api/v1/categorias",
  "GET /api/v1/lancamentos",
  "POST /api/v1/lancamentos",
  "POST /api/v1/sync",
  "PATCH /api/v1/lancamentos/:id",
  "POST /api/v1/lancamentos/:id/pagamento",
  "DELETE /api/v1/lancamentos/:id/pagamento",
  "GET /api/v1/painel",
  "GET /api/v1/relatorios/categoria-orcamento",
  "GET /api/v1/relatorios/evolucao-12-meses",
  "GET /api/v1/relatorios/fluxo-projetado",
  "GET /api/v1/relatorios/saldos",
  "GET /api/v1/transferencias",
  "POST /api/v1/transferencias",
  "DELETE /api/v1/transferencias/:id",
  "POST /api/v1/parcelamentos",
  "GET /api/v1/recorrencias",
  "POST /api/v1/recorrencias",
  "PATCH /api/v1/recorrencias/:id",
  "POST /api/v1/lancamentos/:id/anexos",
  "GET /api/v1/anexos/:id",
  "DELETE /api/v1/anexos/:id",
  "POST /api/v1/importacoes",
  "GET /api/v1/importacoes/:id",
  "POST /api/v1/contas/:id/ajustes",
  "POST /api/v1/categorias",
  "PATCH /api/v1/categorias/:id",
  "GET /api/v1/orcamentos",
  "PUT /api/v1/orcamentos",
  "POST /api/v1/orcamentos/copia",
  "GET /api/v1/metas",
  "POST /api/v1/metas",
  "PATCH /api/v1/metas/:id",
  "GET /api/v1/meta-poupanca",
  "PUT /api/v1/meta-poupanca",
  "GET /api/v1/resumo-familiar",
];

const CONTA_A = "01JFFNC0NTAA00000000000001";
let CATEGORIA_A = "";

const ADMIN_A = "admin-a@example.com";
const ADMIN_B = "admin-b@example.com";
const ADULTO_B = "adulto-b@example.com";
const DA_FAMILIA_A = ["fam-a", "u-a-admin", "u-a-filho", ADMIN_A, "filho-a@example.com", "Nome A"];

let db: D1Database;
let encerrar: () => Promise<void>;

async function pedir(
  como: string,
  metodo: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  caminho: string,
  corpo?: unknown,
): Promise<Response> {
  const init: RequestInit = { method: metodo };
  if (corpo !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request(caminho, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

/** Tudo o que existe da família A, para provar que continua intacto. */
async function fotografiaDaFamiliaA() {
  const tabelas = [
    "usuarios",
    "log_auditoria",
    "feature_flags",
    "feedback_ajuda",
    "contas",
    "categorias",
    "lancamentos",
    "transferencias",
    "ajustes_saldo",
    "importacoes",
    "orcamentos",
    "metas",
  ];
  return Promise.all(
    tabelas.map(
      async (tabela) =>
        (await db.prepare(`SELECT * FROM ${tabela} WHERE familia_id = 'fam-a'`).all()).results,
    ),
  );
}

async function semDadosDaFamiliaA(resposta: Response) {
  expect(resposta.status).toBe(200);
  const corpo = await resposta.text();
  for (const dado of DA_FAMILIA_A) expect(corpo).not.toContain(dado);
}

let antes: Awaited<ReturnType<typeof fotografiaDaFamiliaA>>;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, familia: string, nome: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', '${familia}', '${nome}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM metas",
      "DELETE FROM orcamentos",
      "DELETE FROM anexos",
      "DELETE FROM importacoes",
      "DELETE FROM ajustes_saldo",
      "DELETE FROM transferencias",
      "DELETE FROM lancamentos",
      "DELETE FROM recorrencias",
      "DELETE FROM categorias",
      "DELETE FROM contas",
      "DELETE FROM feedback_ajuda",
      "DELETE FROM feature_flags",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')",
      usuario("u-a-admin", "fam-a", "Nome A", ADMIN_A, "administrador"),
      usuario("u-a-filho", "fam-a", "Nome A filho", "filho-a@example.com", "filho"),
      usuario("u-b-admin", "fam-b", "Nome B", ADMIN_B, "administrador"),
      usuario("u-b-adulto", "fam-b", "Nome B adulto", ADULTO_B, "adulto"),
    ].map((sql) => db.prepare(sql)),
  );
  // A família A tem registro em cada tabela.
  await pedir(ADMIN_A, "PATCH", "/api/v1/membros/u-a-filho", { papel: "adulto" });
  await pedir(ADMIN_A, "PUT", "/api/v1/flags/sugestoes_enabled", { ligada: true });
  await pedir(ADMIN_A, "POST", "/api/v1/ajuda/feedback", { slug: "index", ajudou: true });
  await criarApp().request(
    "/api/v1/contas",
    {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": CONTA_A },
      body: JSON.stringify({ nome: "Nome A", tipo: "corrente", saldoInicialCentavos: 100 }),
    },
    { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ADMIN_A, DB: db },
  );
  await pedir(ADMIN_A, "GET", "/api/v1/categorias");
  const categoriaA = await db
    .prepare("SELECT id FROM categorias WHERE familia_id = 'fam-a' AND nome = 'Mercado'")
    .first<{ id: string }>();
  CATEGORIA_A = categoriaA?.id ?? "";
  await pedir(ADMIN_A, "POST", "/api/v1/lancamentos", {
    tipo: "despesa",
    contaId: CONTA_A,
    categoriaId: CATEGORIA_A,
    descricao: "Nome A mercado",
    valorCentavos: 100,
    vencimento: "2026-12-07",
  });
  // Direto no banco: a família A tem uma conta só.
  await db
    .prepare(
      `INSERT INTO transferencias VALUES ('transf-a', 'fam-a', '${CONTA_A}', '${CONTA_A}', 100,
         '2026-12-07', 'comum', '2026-12-07', NULL)`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO ajustes_saldo VALUES ('ajuste-a', 'fam-a', '${CONTA_A}', '2026-12-07', 100, 0,
         'u-a-admin')`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO orcamentos VALUES ('orc-a', 'fam-a', '${CATEGORIA_A}', '2026-12', 150000)`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO metas VALUES ('meta-a', 'fam-a', 'Nome A viagem', '${CONTA_A}', 800000, NULL,
         '2026-12-07', 0, NULL)`,
    )
    .run();
  antes = await fotografiaDaFamiliaA();
  expect(antes.map((linhas) => linhas.length)).toEqual([2, 4, 1, 1, 1, 35, 1, 1, 1, 0, 1, 1]);
});

describe("FFN-ADR-007 — isolamento entre famílias", () => {
  it("FFN-08: toda rota registrada tem caso de isolamento", () => {
    const registradas = criarApp()
      .routes.filter((rota) => rota.method !== "ALL")
      .map((rota) => `${rota.method} ${rota.path}`);

    expect([...new Set(registradas)].sort()).toEqual([...ROTAS_COBERTAS].sort());
  });

  it.each([ADMIN_B, ADULTO_B])("FFN-08: /eu de %s não traz nada da família A", async (como) => {
    const resposta = await pedir(como, "GET", "/api/v1/eu");

    await semDadosDaFamiliaA(resposta.clone());
    // A flag ligada por A não vale em B.
    expect(await resposta.json()).toMatchObject({
      familiaId: "fam-b",
      flags: ["help_center_enabled"],
    });
  });

  it.each([
    "/api/v1/membros",
    "/api/v1/auditoria",
    "/api/v1/flags",
    "/api/v1/contas",
    "/api/v1/lancamentos",
    "/api/v1/transferencias?mes=2026-12",
    "/api/v1/orcamentos?mes=2026-12",
    "/api/v1/metas",
    "/api/v1/metas?arquivadas=true",
  ])("FFN-08: GET %s da família B não traz nada da família A", async (caminho) => {
    await semDadosDaFamiliaA(await pedir(ADMIN_B, "GET", caminho));
  });

  it("FFN-08: administrador B não altera membro da família A", async () => {
    for (const corpo of [{ ativo: false }, { papel: "filho" }, { email: "x@example.com" }]) {
      const resposta = await pedir(ADMIN_B, "PATCH", "/api/v1/membros/u-a-admin", corpo);
      expect(resposta.status).toBe(404);
    }
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não transfere entre contas de A nem cancela a transferência", async () => {
    const criar = await pedir(ADULTO_B, "POST", "/api/v1/transferencias", {
      contaOrigemId: CONTA_A,
      contaDestinoId: "outra",
      valorCentavos: 1,
      data: "2026-12-07",
    });
    const cancelar = await pedir(ADULTO_B, "DELETE", "/api/v1/transferencias/transf-a");

    expect([criar.status, cancelar.status]).toEqual([404, 404]);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não ajusta o saldo de conta da família A", async () => {
    const resposta = await pedir(ADULTO_B, "POST", `/api/v1/contas/${CONTA_A}/ajustes`, {
      novoSaldoCentavos: 5,
      data: "2026-12-07",
    });

    expect(resposta.status).toBe(404);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não define nem copia orçamento da categoria da família A", async () => {
    const definir = await pedir(ADULTO_B, "PUT", "/api/v1/orcamentos", {
      mes: "2026-12",
      limites: [{ categoriaId: CATEGORIA_A, limiteCentavos: 1 }],
    });
    const copiar = await pedir(ADULTO_B, "POST", "/api/v1/orcamentos/copia", {
      de: "2026-12",
      para: "2027-01",
    });

    expect(definir.status).toBe(404);
    expect(await copiar.json()).toEqual({ copiados: 0 });
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-T09-CA-06: o resumo de B não traz meta nem número da família A", async () => {
    await pedir(ADMIN_A, "PATCH", "/api/v1/metas/meta-a", { visivelFilhos: true });
    await pedir(ADMIN_A, "PUT", "/api/v1/meta-poupanca", { percentual: 15 });

    const resposta = await pedir(ADULTO_B, "GET", "/api/v1/resumo-familiar");

    await semDadosDaFamiliaA(resposta.clone());
    expect(await resposta.json()).toMatchObject({
      valorPoupadoCentavos: 0,
      percentual: null,
      metaPoupancaPercentual: null,
      metas: [],
    });
  });

  it("FFN-T06-CA-14: adulto B não vê nem altera a meta de poupança da família A", async () => {
    await pedir(ADMIN_A, "PUT", "/api/v1/meta-poupanca", { percentual: 15 });

    const ler = await pedir(ADULTO_B, "GET", "/api/v1/meta-poupanca");
    expect(await ler.json()).toEqual({ percentual: null });
    await pedir(ADULTO_B, "PUT", "/api/v1/meta-poupanca", { percentual: 40 });

    const deA = await pedir(ADMIN_A, "GET", "/api/v1/meta-poupanca");
    expect(await deA.json()).toEqual({ percentual: 15 });
  });

  it("FFN-T06-CA-16: adulto B não altera a visibilidade da meta da família A (404)", async () => {
    const resposta = await pedir(ADULTO_B, "PATCH", "/api/v1/metas/meta-a", {
      visivelFilhos: true,
    });

    expect(resposta.status).toBe(404);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-T06-CA-23: adulto B não edita nem arquiva a meta da família A (404)", async () => {
    const resposta = await pedir(ADULTO_B, "PATCH", "/api/v1/metas/meta-a", {
      nome: "Invadida",
      arquivada: true,
    });

    expect(resposta.status).toBe(404);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não cria meta ligada à conta da família A", async () => {
    const resposta = await pedir(ADULTO_B, "POST", "/api/v1/metas", {
      nome: "Intrusa",
      contaReservaId: CONTA_A,
      valorAlvoCentavos: 1,
    });

    expect(resposta.status).toBe(404);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não parcela na conta nem na categoria da família A", async () => {
    const resposta = await pedir(ADULTO_B, "POST", "/api/v1/parcelamentos", {
      tipo: "despesa",
      contaId: CONTA_A,
      categoriaId: CATEGORIA_A,
      totalCentavos: 100,
      parcelas: 2,
      primeiroVencimento: "2026-12-07",
    });

    expect(resposta.status).toBe(404);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não vê, não encerra nem cria recorrência na família A", async () => {
    await db
      .prepare(
        `INSERT INTO recorrencias VALUES ('rec-a', 'fam-a', 'Nome A aluguel', 100, '${CONTA_A}',
           '${CATEGORIA_A}', 5, '2026-12-01', NULL, 1, 'u-a-admin')`,
      )
      .run();

    await semDadosDaFamiliaA(await pedir(ADULTO_B, "GET", "/api/v1/recorrencias"));
    const encerrar = await pedir(ADULTO_B, "PATCH", "/api/v1/recorrencias/rec-a", { ativa: false });
    const criar = await pedir(ADULTO_B, "POST", "/api/v1/recorrencias", {
      contaId: CONTA_A,
      categoriaId: CATEGORIA_A,
      valorCentavos: 100,
      diaDoMes: 5,
      inicio: "2026-12-07",
    });

    expect([encerrar.status, criar.status]).toEqual([404, 404]);
    expect(await db.prepare("SELECT id, ativa FROM recorrencias").first()).toEqual({
      id: "rec-a",
      ativa: 1,
    });
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não vê, não exclui nem envia anexo na família A", async () => {
    const lancamentoA = await db
      .prepare("SELECT id FROM lancamentos WHERE familia_id = 'fam-a'")
      .first<{ id: string }>();
    await db
      .prepare(
        `INSERT INTO anexos VALUES ('anexo-a', 'fam-a', ?, 'anexos/fam-a/x', 'application/pdf',
           10, '2026-12-07', NULL)`,
      )
      .bind(lancamentoA?.id)
      .run();
    const formulario = new FormData();
    formulario.set("arquivo", new File(["%PDF-1.7"], "a.pdf"));

    const ver = await pedir(ADULTO_B, "GET", "/api/v1/anexos/anexo-a");
    const excluir = await pedir(ADULTO_B, "DELETE", "/api/v1/anexos/anexo-a");
    const enviar = await criarApp().request(
      `/api/v1/lancamentos/${lancamentoA?.id ?? ""}/anexos`,
      {
        method: "POST",
        headers: {
          "sec-fetch-site": "same-origin",
          "idempotency-key": "01JFFNANEX0000000000000009",
        },
        body: formulario,
      },
      { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ADULTO_B, DB: db },
    );

    expect([ver.status, excluir.status, enviar.status]).toEqual([404, 404, 404]);
    expect(await db.prepare("SELECT id FROM anexos").first()).toEqual({ id: "anexo-a" });
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não consulta nem envia importação para a família A", async () => {
    await db
      .prepare(
        `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, status, criada_em)
         VALUES ('imp-a', 'fam-a', '${CONTA_A}', 'caixa', 'ofx', 'recebida', '2026-12-07')`,
      )
      .run();
    const formulario = new FormData();
    formulario.set("banco", "caixa");
    formulario.set("formato", "ofx");
    formulario.set("contaId", CONTA_A);
    formulario.set("arquivo", new File(["<OFX>"], "a.ofx"));

    const ver = await pedir(ADULTO_B, "GET", "/api/v1/importacoes/imp-a");
    const enviar = await criarApp().request(
      "/api/v1/importacoes",
      { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: formulario },
      { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ADULTO_B, DB: db },
    );

    expect([ver.status, enviar.status]).toEqual([404, 404]);
    expect((await db.prepare("SELECT id FROM importacoes").all()).results).toEqual([{ id: "imp-a" }]);
  });

  it("FFN-08: admin B não altera nem cria dentro de categoria da família A", async () => {
    const altera = await pedir(ADMIN_B, "PATCH", `/api/v1/categorias/${CATEGORIA_A}`, {
      arquivada: true,
    });
    const cria = await pedir(ADMIN_B, "POST", "/api/v1/categorias", {
      nome: "Intrusa",
      tipo: "despesa",
      paiId: CATEGORIA_A,
    });

    expect([altera.status, cria.status]).toEqual([404, 404]);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: o painel de B vem zerado, sem os dados da família A", async () => {
    const resposta = await pedir(ADULTO_B, "GET", "/api/v1/painel?mes=2026-12");

    await semDadosDaFamiliaA(resposta.clone());
    expect(await resposta.json()).toMatchObject({
      saldoContasCentavos: 0,
      previsto: { receitasCentavos: 0, despesasCentavos: 0 },
      vencimentos: [],
    });
  });

  it("FFN-08: o relatório de categorias de B vem vazio, sem os dados da família A", async () => {
    const resposta = await pedir(
      ADULTO_B,
      "GET",
      "/api/v1/relatorios/categoria-orcamento?mes=2026-12",
    );

    await semDadosDaFamiliaA(resposta.clone());
    expect(await resposta.json()).toEqual({ mes: "2026-12", itens: [] });
  });

  it("FFN-08: evolução e saldos de B não trazem os dados da família A", async () => {
    const evolucao = await pedir(
      ADULTO_B,
      "GET",
      "/api/v1/relatorios/evolucao-12-meses?mes=2026-12",
    );
    await semDadosDaFamiliaA(evolucao.clone());
    const { meses } = (await evolucao.json()) as { meses: Record<string, number>[] };
    expect(meses).toHaveLength(12);
    expect(meses.every((m) => m.receitasCentavos === 0 && m.despesasCentavos === 0)).toBe(true);

    await semDadosDaFamiliaA((await pedir(ADULTO_B, "GET", "/api/v1/relatorios/saldos")).clone());
  });

  it("FFN-08: adulto B não lança na conta nem na categoria da família A", async () => {
    const resposta = await pedir(ADULTO_B, "POST", "/api/v1/lancamentos", {
      tipo: "despesa",
      contaId: CONTA_A,
      categoriaId: CATEGORIA_A,
      valorCentavos: 1,
      vencimento: "2026-12-07",
    });

    expect(resposta.status).toBe(404);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: o lote de B não grava nem revela nada da família A", async () => {
    const lancamentoA = await db
      .prepare("SELECT id FROM lancamentos WHERE familia_id = 'fam-a'")
      .first<{ id: string }>();
    const resposta = await pedir(ADULTO_B, "POST", "/api/v1/sync", [
      {
        clientId: lancamentoA?.id,
        tipo: "lancamento.criar",
        criadoEm: "2026-12-07T10:00:00Z",
        payload: {
          tipo: "despesa",
          contaId: CONTA_A,
          categoriaId: CATEGORIA_A,
          valorCentavos: 1,
          vencimento: "2026-12-07",
        },
      },
    ]);

    expect(await resposta.json()).toEqual([
      { clientId: lancamentoA?.id, resultado: "rejeitada", motivo: "nao_encontrado" },
    ]);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não altera, paga nem cancela lançamento da família A", async () => {
    const doA = await db
      .prepare("SELECT id FROM lancamentos WHERE familia_id = 'fam-a'")
      .first<{ id: string }>();
    const caminho = `/api/v1/lancamentos/${doA?.id}`;

    for (const resposta of [
      await pedir(ADULTO_B, "PATCH", caminho, { descricao: "x" }),
      await pedir(ADULTO_B, "PATCH", caminho, { estado: "cancelado" }),
      await pedir(ADULTO_B, "POST", `${caminho}/pagamento`, { pagoEm: "2026-12-07" }),
      await pedir(ADULTO_B, "DELETE", `${caminho}/pagamento`),
    ]) {
      expect(resposta.status).toBe(404);
    }
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: as categorias de B são outras, e A continua com as suas", async () => {
    const resposta = await pedir(ADULTO_B, "GET", "/api/v1/categorias");
    const deB = ((await resposta.json()) as { id: string }[]).map((categoria) => categoria.id);
    const deA = antes[5]?.map((linha) => (linha as { id: string }).id) ?? [];

    expect(deB).toHaveLength(35);
    expect(deB.filter((id) => deA.includes(id))).toEqual([]);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: adulto B não altera nem reaproveita a conta da família A", async () => {
    const alterar = await pedir(ADULTO_B, "PATCH", `/api/v1/contas/${CONTA_A}`, {
      arquivada: true,
    });
    const repetir = await criarApp().request(
      "/api/v1/contas",
      {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": CONTA_A },
        body: JSON.stringify({ nome: "B", tipo: "corrente", saldoInicialCentavos: 0 }),
      },
      { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ADULTO_B, DB: db },
    );

    expect([alterar.status, repetir.status]).toEqual([404, 409]);
    expect(await repetir.text()).not.toContain("Nome A");
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: convite, flag e feedback de B ficam em B", async () => {
    const convite = await pedir(ADMIN_B, "POST", "/api/v1/membros", {
      email: "novo-b@example.com",
      papel: "filho",
    });
    const flag = await pedir(ADMIN_B, "PUT", "/api/v1/flags/help_center_enabled", {
      ligada: false,
    });
    const feedback = await pedir(ADULTO_B, "POST", "/api/v1/ajuda/feedback", {
      slug: "index",
      ajudou: false,
    });

    expect([convite.status, flag.status, feedback.status]).toEqual([201, 200, 204]);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it.each([
    ["POST", "/api/v1/membros", { email: "x@example.com", papel: "filho" }],
    ["PATCH", "/api/v1/membros/u-b-adulto", { ativo: false }],
    ["PUT", "/api/v1/flags/sugestoes_enabled", { ligada: false }],
    ["POST", "/api/v1/ajuda/feedback", { slug: "index", ajudou: true }],
  ] as const)("FFN-08: %s %s recusa familiaId no corpo", async (metodo, caminho, corpo) => {
    const resposta = await pedir(ADMIN_B, metodo, caminho, { ...corpo, familiaId: "fam-a" });

    expect(resposta.status).toBe(400);
    expect(await fotografiaDaFamiliaA()).toEqual(antes);
  });

  it("FFN-08: artigo restrito continua restrito por papel em qualquer família", async () => {
    const resposta = await pedir(ADULTO_B, "GET", "/api/v1/ajuda/artigos/administrador/guia");

    expect(resposta.status).toBe(404);
  });
});
