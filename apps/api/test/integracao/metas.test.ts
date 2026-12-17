/** FFN-T06-CA-03, CA-09 a CA-13 e CA-15 a CA-17 — metas ligadas a contas de reserva (B-028.3). */
import type { D1Database } from "@cloudflare/workers-types";
import { hojeEmSaoPaulo } from "@famfinance/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const OUTRA_FAMILIA = "outra@example.com";
const CHAVE = "01JFFNMETA0000000000000001";
const HOJE = hojeEmSaoPaulo();
const MES_ATUAL = HOJE.slice(0, 7);
const ANO = Number(HOJE.slice(0, 4));
const PRAZO = `${ANO + 1}-12`;

let db: D1Database;
let encerrar: () => Promise<void>;

interface MetaListada {
  id: string;
  nome: string;
  contaReservaId: string;
  contaNome: string;
  contaArquivada: boolean;
  valorAlvoCentavos: number;
  prazo: string | null;
  saldoCentavos: number;
  progressoPercentual: number;
  atingida: boolean;
  visivelFilhos: boolean;
  arquivada: boolean;
}

async function pedir(
  metodo: "GET" | "POST" | "PATCH",
  {
    corpo,
    chave,
    como = ADULTO,
    id,
    consulta = "",
  }: { corpo?: unknown; chave?: string; como?: string; id?: string; consulta?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  const init: RequestInit = { method: metodo, headers };
  if (chave !== undefined) headers["idempotency-key"] = chave;
  if (corpo !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(corpo);
  }
  return criarApp().request((id ? `/api/v1/metas/${id}` : "/api/v1/metas") + consulta, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
  });
}

const criar = (corpo: unknown, chave = CHAVE, como = ADULTO) =>
  pedir("POST", { corpo, chave, como });
const nova = (extra: Record<string, unknown> = {}) => ({
  nome: "Viagem",
  contaReservaId: "cofrinho",
  valorAlvoCentavos: 800_000,
  prazo: PRAZO,
  ...extra,
});
const listar = async (como = ADULTO) => {
  const resposta = await pedir("GET", { como });
  expect(resposta.status).toBe(200);
  return ((await resposta.json()) as { metas: MetaListada[] }).metas;
};
const total = async () =>
  (await db.prepare("SELECT COUNT(*) AS n FROM metas").first<{ n: number }>())?.n;

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  const usuario = (id: string, familia: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', '${familia}', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  const conta = (id: string, familia: string, tipo: string, saldo: number, arquivada = "NULL") =>
    `INSERT INTO contas VALUES ('${id}', '${familia}', '${id}', '${tipo}', NULL, NULL, ${saldo}, ${arquivada}, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM metas",
      "DELETE FROM ajustes_saldo",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')",
      usuario("u-adulto", "fam-a", ADULTO, "adulto"),
      usuario("u-filho", "fam-a", FILHO, "filho"),
      usuario("u-outra", "fam-b", OUTRA_FAMILIA, "adulto"),
      conta("cofrinho", "fam-a", "cofrinho", 200_000),
      conta("corrente", "fam-a", "corrente", 100_000),
      conta("invest", "fam-a", "investimento", 900_000),
      conta("antigo", "fam-a", "investimento", 10_000, "'2026-01-02'"),
      conta("alheia", "fam-b", "cofrinho", 5_000),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T06-CA-03 — meta ligada a uma reserva", () => {
  it("FFN-T06-CA-03: R$ 2.000 de R$ 8.000 mostram 25%", async () => {
    const resposta = await criar(nova());

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toMatchObject({
      id: CHAVE,
      nome: "Viagem",
      contaReservaId: "cofrinho",
      valorAlvoCentavos: 800_000,
      prazo: PRAZO,
    });
    expect(await listar()).toEqual([
      {
        id: CHAVE,
        nome: "Viagem",
        contaReservaId: "cofrinho",
        contaNome: "cofrinho",
        contaArquivada: false,
        valorAlvoCentavos: 800_000,
        prazo: PRAZO,
        saldoCentavos: 200_000,
        progressoPercentual: 25,
        atingida: false,
        visivelFilhos: false,
        arquivada: false,
      },
    ]);
  });

  it("FFN-T06-CA-03: a criação é auditada", async () => {
    await criar(nova());

    const log = await db
      .prepare("SELECT entidade, acao, entidade_id FROM log_auditoria")
      .all<{ entidade: string; acao: string; entidade_id: string }>();
    expect(log.results).toEqual([{ entidade: "meta", acao: "criar", entidade_id: CHAVE }]);
  });

  it("FFN-T06-CA-03: corpo fora do formato dá 400 e nada é gravado", async () => {
    for (const corpo of [
      nova({ nome: "" }),
      nova({ nome: "x".repeat(61) }),
      nova({ valorAlvoCentavos: 0 }),
      nova({ valorAlvoCentavos: 10_000_000_001 }),
      nova({ valorAlvoCentavos: 1.5 }),
      nova({ prazo: "2027-13" }),
      nova({ extra: 1 }),
      { nome: "Sem conta", valorAlvoCentavos: 1 },
    ]) {
      expect((await criar(corpo)).status).toBe(400);
    }
    expect((await criar(nova(), "chave-invalida")).status).toBe(400);
    expect(await total()).toBe(0);
  });
});

describe("FFN-T06-CA-09 — meta sem prazo e com prazo vencido", () => {
  it("FFN-T06-CA-09: meta sem prazo é criada e a lista mostra prazo nulo", async () => {
    const resposta = await criar({
      nome: "Reserva",
      contaReservaId: "cofrinho",
      valorAlvoCentavos: 500_000,
    });

    expect(resposta.status).toBe(201);
    expect(await listar()).toMatchObject([
      { nome: "Reserva", prazo: null, progressoPercentual: 40 },
    ]);
  });

  it("FFN-T06-CA-09: prazo anterior ao mês atual é recusado com 422; o mês atual vale", async () => {
    const [ano, mes] = MES_ATUAL.split("-").map(Number) as [number, number];
    const anterior = mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`;

    expect((await criar(nova({ prazo: anterior }))).status).toBe(422);
    expect(await total()).toBe(0);
    expect((await criar(nova({ prazo: MES_ATUAL }))).status).toBe(201);
  });

  it("FFN-T06-CA-09: a lista põe o prazo mais próximo primeiro e os sem prazo depois", async () => {
    await criar(nova({ nome: "Sem prazo", prazo: undefined }), "01JFFNMETA0000000000000002");
    await criar(nova({ nome: "Longe", prazo: `${ANO + 3}-01` }), "01JFFNMETA0000000000000003");
    await criar(nova({ nome: "Perto", prazo: `${ANO + 1}-01` }), "01JFFNMETA0000000000000004");

    expect((await listar()).map((m) => m.nome)).toEqual(["Perto", "Longe", "Sem prazo"]);
  });
});

describe("FFN-T06-CA-10 — progresso limitado a 100%", () => {
  it("FFN-T06-CA-10: R$ 9.000 numa meta de R$ 8.000 mostram 100% e atingida", async () => {
    await criar(nova({ contaReservaId: "invest" }));

    expect(await listar()).toMatchObject([
      { saldoCentavos: 900_000, progressoPercentual: 100, atingida: true },
    ]);
  });

  it("FFN-T06-CA-10: saldo negativo conta 0% e o percentual arredonda para baixo", async () => {
    await criar(nova({ valorAlvoCentavos: 300_000 }));
    await db.prepare("UPDATE contas SET saldo_inicial_centavos = -50 WHERE id = 'cofrinho'").run();
    expect(await listar()).toMatchObject([{ progressoPercentual: 0, atingida: false }]);

    await db
      .prepare("UPDATE contas SET saldo_inicial_centavos = 199999 WHERE id = 'cofrinho'")
      .run();
    expect(await listar()).toMatchObject([{ progressoPercentual: 66 }]);
  });

  it("FFN-T06-CA-10: 99,9% arredonda para baixo (99%, não atingida) e saldo igual ao alvo dá 100% atingida", async () => {
    await criar(nova({ valorAlvoCentavos: 300_000 }));
    await db
      .prepare("UPDATE contas SET saldo_inicial_centavos = 299999 WHERE id = 'cofrinho'")
      .run();
    expect(await listar()).toMatchObject([{ progressoPercentual: 99, atingida: false }]);

    await db
      .prepare("UPDATE contas SET saldo_inicial_centavos = 300000 WHERE id = 'cofrinho'")
      .run();
    expect(await listar()).toMatchObject([{ progressoPercentual: 100, atingida: true }]);
  });
});

describe("FFN-T06-CA-11 — a meta só liga a conta de reserva ativa", () => {
  it("FFN-T06-CA-11: corrente e investimento arquivado dão 422; só o cofrinho é criado", async () => {
    const corrente = await criar(
      nova({ contaReservaId: "corrente" }),
      "01JFFNMETA0000000000000002",
    );
    const arquivada = await criar(nova({ contaReservaId: "antigo" }), "01JFFNMETA0000000000000003");
    const cofrinho = await criar(nova());

    expect([corrente.status, arquivada.status, cofrinho.status]).toEqual([422, 422, 201]);
    expect(await total()).toBe(1);
  });

  it("FFN-T06-CA-11: conta inexistente ou de outra família dá 404", async () => {
    const outra = await criar(nova({ contaReservaId: "alheia" }));
    const inexistente = await criar(
      nova({ contaReservaId: "nao-existe" }),
      "01JFFNMETA0000000000000002",
    );

    expect([outra.status, inexistente.status]).toEqual([404, 404]);
    expect(await total()).toBe(0);
  });

  it("FFN-T06-CA-11: meta de conta arquivada depois continua na lista, avisando", async () => {
    await criar(nova());
    await db.prepare("UPDATE contas SET arquivado_em = '2026-12-01' WHERE id = 'cofrinho'").run();

    expect(await listar()).toMatchObject([{ contaArquivada: true, saldoCentavos: 200_000 }]);
  });
});

describe("FFN-T06-CA-12 — duas metas na mesma conta", () => {
  it("FFN-T06-CA-12: as duas usam o saldo inteiro, 25% e 50%", async () => {
    await criar(nova());
    await criar(nova({ nome: "Carro", valorAlvoCentavos: 400_000 }), "01JFFNMETA0000000000000002");

    const metas = await listar();
    expect(metas.map((m) => [m.valorAlvoCentavos, m.progressoPercentual]).sort()).toEqual([
      [400_000, 50],
      [800_000, 25],
    ]);
  });

  it("FFN-T06-CA-12: o saldo do investimento inclui os ajustes de saldo", async () => {
    await db
      .prepare(
        `INSERT INTO ajustes_saldo VALUES ('aj1', 'fam-a', 'invest', '2026-03-10', 1000000, 100000, 'u-adulto')`,
      )
      .run();
    await criar(nova({ contaReservaId: "invest", valorAlvoCentavos: 2_000_000 }));

    expect(await listar()).toMatchObject([{ saldoCentavos: 1_000_000, progressoPercentual: 50 }]);
  });
});

describe("FFN-T06-CA-13 — só adultos e só da própria família", () => {
  it("FFN-T06-CA-13: filho recebe 403 em GET e em POST, até com corpo inválido", async () => {
    const ver = await pedir("GET", { como: FILHO });
    const gravar = await criar(nova(), CHAVE, FILHO);
    const invalido = await criar({ lixo: true }, CHAVE, FILHO);

    expect([ver.status, gravar.status, invalido.status]).toEqual([403, 403, 403]);
    expect(await total()).toBe(0);
  });

  it("FFN-T06-CA-13: a meta de outra família nunca aparece", async () => {
    await criar(nova());

    expect(await listar(OUTRA_FAMILIA)).toEqual([]);
  });
});

describe("Intercalação 1 — o mesmo POST repetido", () => {
  it("FFN-T06-CA-03: duas chamadas iguais dão 1 linha, 201 e 200, e 1 registro de auditoria", async () => {
    const primeira = await criar(nova());
    const segunda = await criar(nova());

    expect([primeira.status, segunda.status]).toEqual([201, 200]);
    expect(await segunda.json()).toMatchObject({ id: CHAVE, nome: "Viagem" });
    expect(await total()).toBe(1);
    expect(
      (await db.prepare("SELECT COUNT(*) AS n FROM log_auditoria").first<{ n: number }>())?.n,
    ).toBe(1);
  });

  it("FFN-T06-CA-03: o mesmo id com conta, valor ou prazo diferentes dá 409", async () => {
    await criar(nova());

    for (const diferente of [
      nova({ contaReservaId: "invest" }),
      nova({ valorAlvoCentavos: 1 }),
      nova({ prazo: undefined }),
      nova({ nome: "Outro" }),
    ]) {
      expect((await criar(diferente)).status).toBe(409);
    }
    expect(await total()).toBe(1);
  });

  it("FFN-T06-CA-03: o id já usado por outra família dá 409 e nada vaza", async () => {
    await db
      .prepare(
        `INSERT INTO metas VALUES ('${CHAVE}', 'fam-b', 'Alheia', 'alheia', 100, NULL, '2026-01-01', 0, NULL)`,
      )
      .run();

    const resposta = await criar(nova());

    expect(resposta.status).toBe(409);
    expect(await resposta.text()).not.toContain("Alheia");
  });
});

const alterar = (corpo: unknown, id = CHAVE, como = ADULTO) => pedir("PATCH", { corpo, id, como });
const auditorias = async () =>
  (
    await db
      .prepare("SELECT acao, antes_json AS antes, depois_json AS depois FROM log_auditoria WHERE acao = 'alterar'")
      .all<{ acao: string; antes: string; depois: string }>()
  ).results;

describe("FFN-T06-CA-15 — visível aos filhos na criação", () => {
  it("FFN-T06-CA-15: sem a marca a meta nasce não visível; com a marca, visível", async () => {
    const sem = await criar(nova());
    const com = await criar(nova({ visivelFilhos: true }), "01JFFNMETA0000000000000002");

    expect([sem.status, com.status]).toEqual([201, 201]);
    expect(await sem.json()).toMatchObject({ visivelFilhos: false });
    expect(await com.json()).toMatchObject({ visivelFilhos: true });
    expect((await listar()).map((m) => [m.id, m.visivelFilhos]).sort()).toEqual([
      [CHAVE, false],
      ["01JFFNMETA0000000000000002", true],
    ]);
  });

  it("FFN-T06-CA-15: visivelFilhos que não é booleano dá 400", async () => {
    expect((await criar(nova({ visivelFilhos: "sim" }))).status).toBe(400);
    expect(await total()).toBe(0);
  });

  it("FFN-T06-CA-15: repetir o POST com marca diferente dá 409 (intercalação com o PATCH)", async () => {
    await criar(nova());
    await alterar({ visivelFilhos: true });

    expect((await criar(nova())).status).toBe(409);
  });
});

describe("FFN-T06-CA-16 — o adulto liga e desliga a visibilidade", () => {
  it("FFN-T06-CA-16: PATCH devolve 200, grava e audita antes e depois", async () => {
    await criar(nova());

    const resposta = await alterar({ visivelFilhos: true });

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ id: CHAVE, visivelFilhos: true });
    expect(await listar()).toMatchObject([{ id: CHAVE, visivelFilhos: true }]);
    const [registro] = await auditorias();
    expect(JSON.parse(registro?.antes ?? "{}")).toMatchObject({ visivelFilhos: false });
    expect(JSON.parse(registro?.depois ?? "{}")).toMatchObject({ visivelFilhos: true });
  });

  it("FFN-T06-CA-16: repetir o mesmo valor dá 200 sem nova auditoria", async () => {
    await criar(nova());
    await alterar({ visivelFilhos: true });

    const resposta = await alterar({ visivelFilhos: true });

    expect(resposta.status).toBe(200);
    expect(await auditorias()).toHaveLength(1);
  });

  it("FFN-T06-CA-16: meta inexistente ou de outra família dá 404 e nada muda", async () => {
    await db
      .prepare(
        `INSERT INTO metas VALUES ('alheia-meta', 'fam-b', 'Alheia', 'alheia', 100, NULL, '2026-01-01', 0, NULL)`,
      )
      .run();

    const outra = await alterar({ visivelFilhos: true }, "alheia-meta");
    const inexistente = await alterar({ visivelFilhos: true }, "nao-existe");

    expect([outra.status, inexistente.status]).toEqual([404, 404]);
    const linha = await db
      .prepare("SELECT visivel_filhos AS v FROM metas WHERE id = 'alheia-meta'")
      .first<{ v: number }>();
    expect(linha?.v).toBe(0);
  });

  it("FFN-T06-CA-16: campo desconhecido, corpo vazio ou não booleano dá 400", async () => {
    await criar(nova());

    for (const corpo of [{ lixo: true }, {}, { visivelFilhos: 1 }]) {
      expect((await alterar(corpo)).status).toBe(400);
    }
    expect(await auditorias()).toEqual([]);
  });
});

describe("FFN-T06-CA-17 — o filho não altera a visibilidade", () => {
  it("FFN-T06-CA-17: filho recebe 403 no PATCH, até com corpo inválido, e nada muda", async () => {
    await criar(nova());

    const valido = await alterar({ visivelFilhos: true }, CHAVE, FILHO);
    const invalido = await alterar({ lixo: true }, CHAVE, FILHO);

    expect([valido.status, invalido.status]).toEqual([403, 403]);
    expect(await listar()).toMatchObject([{ visivelFilhos: false }]);
  });
});

const ultimaAuditoria = async () => (await auditorias()).at(-1);
const marcarArquivada = (id = CHAVE) =>
  db.prepare("UPDATE metas SET arquivada_em = '2026-12-10T00:00:00.000Z' WHERE id = ?").bind(id).run();

describe("FFN-T06-CA-18 — editar nome, valor e prazo", () => {
  it("FFN-T06-CA-18: PATCH devolve 200, recalcula o progresso e audita antes e depois", async () => {
    await criar(nova());
    const prazoNovo = `${ANO + 2}-06`;

    const resposta = await alterar({
      nome: "Viagem Europa",
      valorAlvoCentavos: 1_000_000,
      prazo: prazoNovo,
    });

    expect(resposta.status).toBe(200);
    expect(await listar()).toMatchObject([
      {
        nome: "Viagem Europa",
        valorAlvoCentavos: 1_000_000,
        prazo: prazoNovo,
        progressoPercentual: 20,
      },
    ]);
    const registro = await ultimaAuditoria();
    expect(JSON.parse(registro?.antes ?? "{}")).toMatchObject({ nome: "Viagem", prazo: PRAZO });
    expect(JSON.parse(registro?.depois ?? "{}")).toMatchObject({ nome: "Viagem Europa" });
  });
});

describe("FFN-T06-CA-19 — trocar a conta de reserva", () => {
  beforeEach(async () => {
    await db
      .prepare(
        "INSERT INTO contas VALUES ('cofrinho-b', 'fam-a', 'cofrinho-b', 'cofrinho', NULL, NULL, 400000, NULL, '2026-01-01')",
      )
      .run();
  });

  it("FFN-T06-CA-19: o progresso passa a usar o saldo do cofrinho B", async () => {
    await criar(nova());

    const resposta = await alterar({ contaReservaId: "cofrinho-b" });

    expect(resposta.status).toBe(200);
    expect(await listar()).toMatchObject([
      { contaReservaId: "cofrinho-b", saldoCentavos: 400_000, progressoPercentual: 50 },
    ]);
  });

  it("FFN-T06-CA-19: conta corrente e reserva arquivada dão 422; conta de outra família dá 404", async () => {
    await criar(nova());

    const respostas = await Promise.all(
      ["corrente", "antigo", "alheia"].map((contaReservaId) => alterar({ contaReservaId })),
    );

    expect(respostas.map((r) => r.status)).toEqual([422, 422, 404]);
    expect(await listar()).toMatchObject([{ contaReservaId: "cofrinho" }]);
  });
});

describe("FFN-T06-CA-20 — prazo vencido só é recusado quando muda", () => {
  const vencida = async () => {
    await criar(nova());
    await db.prepare("UPDATE metas SET prazo = '2020-01' WHERE id = ?").bind(CHAVE).run();
  };

  it("FFN-T06-CA-20: editar nome ou valor com o prazo vencido passa", async () => {
    await vencida();

    const nome = await alterar({ nome: "Novo" });
    const valor = await alterar({ valorAlvoCentavos: 900_000, prazo: "2020-01" });

    expect([nome.status, valor.status]).toEqual([200, 200]);
  });

  it("FFN-T06-CA-20: mudar o prazo para o passado dá 422 e null remove o prazo", async () => {
    await vencida();

    const passado = await alterar({ prazo: "2020-02" });
    const remover = await alterar({ prazo: null });

    expect([passado.status, remover.status]).toEqual([422, 200]);
    expect(await listar()).toMatchObject([{ prazo: null }]);
  });
});

describe("FFN-T06-CA-21 e CA-22 — arquivar, desarquivar e filtrar", () => {
  it("FFN-T06-CA-21: arquivar tira da lista de ativas, não apaga e desarquivar devolve", async () => {
    await criar(nova({ visivelFilhos: true }));

    const arquivar = await alterar({ arquivada: true });

    expect(arquivar.status).toBe(200);
    expect(await listar()).toEqual([]);
    expect(await total()).toBe(1);
    const registro = await ultimaAuditoria();
    expect(JSON.parse(registro?.antes ?? "{}")).toMatchObject({ arquivadaEm: null });
    expect(JSON.parse(registro?.depois ?? "{}")).toMatchObject({
      arquivadaEm: expect.any(String) as string,
    });

    expect((await alterar({ arquivada: false })).status).toBe(200);
    expect(await listar()).toMatchObject([{ id: CHAVE, arquivada: false, progressoPercentual: 25 }]);
  });

  it("FFN-T06-CA-22: ?arquivadas=true traz só a arquivada, com o progresso", async () => {
    await criar(nova());
    await criar(nova({ nome: "Carro" }), "01JFFNMETA0000000000000002");
    await marcarArquivada();

    const resposta = await pedir("GET", { consulta: "?arquivadas=true" });
    const { metas } = (await resposta.json()) as { metas: MetaListada[] };

    expect(metas).toMatchObject([{ id: CHAVE, arquivada: true, progressoPercentual: 25 }]);
    expect((await listar()).map((m) => m.nome)).toEqual(["Carro"]);
  });

  it("FFN-T06-CA-22: ?arquivadas=false equivale ao padrão e outro valor dá 400", async () => {
    await criar(nova());

    const falso = await pedir("GET", { consulta: "?arquivadas=false" });
    const lixo = await pedir("GET", { consulta: "?arquivadas=talvez" });

    expect(((await falso.json()) as { metas: unknown[] }).metas).toHaveLength(1);
    expect(lixo.status).toBe(400);
  });

  it("FFN-T06-CA-23: filho recebe 403 em GET ?arquivadas, até com valor inválido", async () => {
    await criar(nova());
    await marcarArquivada();

    const respostas = await Promise.all(
      ["?arquivadas=true", "?arquivadas=foo"].map((consulta) =>
        pedir("GET", { consulta, como: FILHO }),
      ),
    );

    expect(respostas.map((r) => r.status)).toEqual([403, 403]);
  });

  it("FFN-T06-CA-22: meta arquivada de outra família não aparece em ?arquivadas=true", async () => {
    await db
      .prepare(
        "INSERT INTO metas VALUES ('alheia-meta', 'fam-b', 'Alheia', 'alheia', 100, NULL, '2026-01-01', 0, '2026-02-01T00:00:00.000Z')",
      )
      .run();

    const resposta = await pedir("GET", { consulta: "?arquivadas=true" });

    expect(((await resposta.json()) as { metas: unknown[] }).metas).toEqual([]);
  });
});

describe("FFN-T06-CA-23 — só adultos e só da própria família", () => {
  it("FFN-T06-CA-23: filho recebe 403 com corpo válido ou inválido e a meta não muda", async () => {
    await criar(nova());

    const respostas = await Promise.all(
      [{ nome: "Invadida" }, { lixo: true }].map((corpo) => alterar(corpo, CHAVE, FILHO)),
    );

    expect(respostas.map((r) => r.status)).toEqual([403, 403]);
    expect(await listar()).toMatchObject([{ nome: "Viagem" }]);
  });

  it("FFN-T06-CA-23: meta de outra família dá 404 e nunca é alterada", async () => {
    await db
      .prepare(
        "INSERT INTO metas VALUES ('alheia-meta', 'fam-b', 'Alheia', 'alheia', 100, NULL, '2026-01-01', 0, NULL)",
      )
      .run();

    const resposta = await alterar({ nome: "Invadida", arquivada: true }, "alheia-meta");

    expect(resposta.status).toBe(404);
    const linha = await db
      .prepare("SELECT nome, arquivada_em AS a FROM metas WHERE id = 'alheia-meta'")
      .first<{ nome: string; a: string | null }>();
    expect(linha).toEqual({ nome: "Alheia", a: null });
  });
});

describe("FFN-T06-CA-24 — edição inválida não altera a meta", () => {
  it("FFN-T06-CA-24: corpo vazio, nome, valor, prazo ou campo inválidos dão 400 e nada muda", async () => {
    await criar(nova());

    for (const corpo of [
      {},
      { nome: "" },
      { nome: "   " },
      { nome: "x".repeat(61) },
      { valorAlvoCentavos: 0 },
      { valorAlvoCentavos: 10_000_000_001 },
      { valorAlvoCentavos: 1.5 },
      { prazo: "2027-13" },
      { prazo: "27-12" },
      { arquivada: "sim" },
      { contaReservaId: "" },
      { lixo: true },
    ]) {
      expect((await alterar(corpo)).status).toBe(400);
    }
    expect(await listar()).toMatchObject([{ nome: "Viagem", valorAlvoCentavos: 800_000 }]);
    expect(await auditorias()).toEqual([]);
  });

  it("FFN-T06-CA-24: repetir a mesma edição válida devolve o mesmo resultado sem nova auditoria", async () => {
    await criar(nova());

    const primeira = await alterar({ nome: "Outro", arquivada: true });
    const segunda = await alterar({ nome: "Outro", arquivada: true });

    expect([primeira.status, segunda.status]).toEqual([200, 200]);
    expect(await auditorias()).toHaveLength(1);
    expect(await total()).toBe(1);
  });
});
