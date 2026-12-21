/** FFN-T04-CA-10 a CA-14 — receber e guardar o arquivo da importação (FFN-B-062). */
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const ADULTO_B = "adulto-b@example.com";
const OFX = new TextEncoder().encode("OFXHEADER:100\n<OFX>\n<STMTTRN>\n<TRNAMT>-1.00\n</STMTTRN>\n</OFX>");

let db: D1Database;
let arquivos: R2Bucket;
let enfileiradas: unknown[] = [];
let filaIndisponivel = false;
let encerrar: () => Promise<void>;

const filaFalsa = () => ({
  send: (mensagem: unknown) =>
    filaIndisponivel ? Promise.reject(new Error("fila fora do ar")) : Promise.resolve(void enfileiradas.push(mensagem)),
});

const pedir = (caminho: string, init: RequestInit = {}, como = ADULTO) =>
  criarApp().request(`/api/v1${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
    ARQUIVOS: arquivos,
    FILA_IMPORTACOES: filaFalsa(),
  });

interface Envio {
  conteudo?: Uint8Array;
  banco?: string;
  formato?: string;
  contaId?: string;
  origem?: string;
  como?: string;
  semArquivo?: boolean;
}

function enviar(envio: Envio = {}) {
  const {
    conteudo = OFX,
    banco = "caixa",
    formato = "ofx",
    contaId = "c1",
    origem = "same-origin",
    como = ADULTO,
    semArquivo = false,
  } = envio;
  const formulario = new FormData();
  formulario.set("banco", banco);
  formulario.set("formato", formato);
  formulario.set("contaId", contaId);
  if (!semArquivo) formulario.set("arquivo", new File([new Uint8Array(conteudo)], "cpf-do-fulano.ofx"));
  return pedir("/importacoes", { method: "POST", headers: { "sec-fetch-site": origem }, body: formulario }, como);
}

const linhas = async (sql: string) => (await db.prepare(sql).all()).results;
const guardados = async () => (await arquivos.list({ prefix: "extratos/" })).objects.map((o) => o.key);

beforeAll(async () => {
  ({ db, arquivos, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  enfileiradas = [];
  filaIndisponivel = false;
  for (const chave of await guardados()) await arquivos.delete(chave);
  const usuario = (id: string, familia: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', '${familia}', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  await db.batch(
    [
      "DELETE FROM importacoes",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')",
      usuario("u-adulto", "fam-a", ADULTO, "adulto"),
      usuario("u-filho", "fam-a", FILHO, "filho"),
      usuario("u-adulto-b", "fam-b", ADULTO_B, "adulto"),
      "INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', 'caixa', NULL, 0, NULL, '2026-01-01')",
      "INSERT INTO contas VALUES ('c-arq', 'fam-a', 'Antiga', 'corrente', NULL, NULL, 0, '2026-02-01', '2026-01-01')",
      "INSERT INTO contas VALUES ('c-b', 'fam-b', 'Conta B', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-T04-CA-10 — receber e guardar", () => {
  it("FFN-T04-CA-10: 202 com o id, arquivo no R2 sem o nome original e importação recebida", async () => {
    const resposta = await enviar();

    expect(resposta.status).toBe(202);
    const { id, status } = (await resposta.json()) as { id: string; status: string };
    expect(status).toBe("recebida");
    expect(await guardados()).toEqual([`extratos/fam-a/${id}`]);
    expect(enfileiradas).toEqual([{ importacaoId: id, familiaId: "fam-a" }]);
    const [linha] = await linhas("SELECT * FROM importacoes");
    expect(linha).toMatchObject({
      id,
      familia_id: "fam-a",
      conta_id: "c1",
      banco: "caixa",
      formato: "ofx",
      status: "recebida",
      arquivo_r2_chave: `extratos/fam-a/${id}`,
      criada_por: "u-adulto",
    });
    expect(String(linha?.hash_arquivo)).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(linha)).not.toContain("cpf-do-fulano");
    expect(await linhas("SELECT entidade, acao FROM log_auditoria")).toEqual([
      { entidade: "importacao", acao: "criar" },
    ]);
  });

  it("FFN-T04-CA-10: o mesmo arquivo enviado de novo cria outra importação", async () => {
    const a = (await (await enviar()).json()) as { id: string };
    const b = (await (await enviar()).json()) as { id: string };
    expect(a.id).not.toBe(b.id);
    expect(await guardados()).toHaveLength(2);
  });
});

describe("FFN-T04-CA-11 — papel", () => {
  it("FFN-T04-CA-11: filho recebe 403 e nada é guardado", async () => {
    const resposta = await enviar({ como: FILHO });
    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toMatchObject({ codigo: "sem_permissao" });
    expect(await guardados()).toEqual([]);
    expect(await linhas("SELECT id FROM importacoes")).toEqual([]);
  });

  it("FFN-T04-CA-11: de outra origem recebe 403", async () => {
    expect((await enviar({ origem: "cross-site" })).status).toBe(403);
    expect(await guardados()).toEqual([]);
  });
});

describe("FFN-T04-CA-12 — tamanho e tipo", () => {
  it("FFN-T04-CA-12: acima de 10 MB recebe 413 arquivo_grande e nada é guardado", async () => {
    const grande = new Uint8Array(10 * 1024 * 1024 + 1);
    grande.set(OFX);
    const resposta = await enviar({ conteudo: grande });
    expect(resposta.status).toBe(413);
    expect(await resposta.json()).toMatchObject({ codigo: "arquivo_grande" });
    expect(await guardados()).toEqual([]);
    expect(await linhas("SELECT id FROM importacoes")).toEqual([]);
  });

  it("FFN-T04-CA-12: Content-Length acima do limite recebe 413 sem ler o corpo", async () => {
    const formulario = new FormData();
    formulario.set("arquivo", new File([new Uint8Array(OFX)], "a.ofx"));
    const resposta = await criarApp().request(
      "/api/v1/importacoes",
      {
        method: "POST",
        headers: { "sec-fetch-site": "same-origin", "content-length": String(11 * 1024 * 1024) },
        body: formulario,
      },
      { ENVIRONMENT: "development", DEV_FAKE_USER_EMAIL: ADULTO, DB: db, ARQUIVOS: arquivos },
    );
    expect(resposta.status).toBe(413);
    expect(await guardados()).toEqual([]);
  });

  it("FFN-T04-CA-12: conteúdo que não bate com o formato recebe 422 tipo_arquivo", async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00, 0x01]);
    for (const conteudo of [pdf, new TextEncoder().encode("Conta;Data;Valor\n")]) {
      const resposta = await enviar({ conteudo });
      expect(resposta.status).toBe(422);
      expect(await resposta.json()).toMatchObject({ codigo: "tipo_arquivo" });
    }
    expect(await guardados()).toEqual([]);
    expect(await linhas("SELECT id FROM importacoes")).toEqual([]);
  });
});

describe("FFN-T04-CA-13 — conta, banco e campos", () => {
  it("FFN-T04-CA-13: conta de outra família recebe 404 e arquivada recebe 422", async () => {
    const outra = await enviar({ contaId: "c-b" });
    expect(outra.status).toBe(404);
    expect(await outra.json()).toMatchObject({ codigo: "nao_encontrado" });
    const arquivada = await enviar({ contaId: "c-arq" });
    expect(arquivada.status).toBe(422);
    expect(await arquivada.json()).toMatchObject({ codigo: "conta_arquivada" });
    expect(await guardados()).toEqual([]);
  });

  it("FFN-T04-CA-13: banco ou formato não suportado e campos faltando recebem 400 validacao", async () => {
    for (const envio of [
      { banco: "nubank" },
      { formato: "pdf" },
      { banco: "generico", formato: "ofx" },
      { semArquivo: true },
    ]) {
      const resposta = await enviar(envio);
      expect(resposta.status).toBe(400);
      expect(await resposta.json()).toMatchObject({ codigo: "validacao" });
    }
    expect(await guardados()).toEqual([]);
  });
});

describe("FFN-T04-CA-14 — consulta", () => {
  it("FFN-T04-CA-14: a família vê o status, sem nome de arquivo, chave do R2 nem conta", async () => {
    const { id } = (await (await enviar()).json()) as { id: string };
    const resposta = await pedir(`/importacoes/${id}`);
    expect(resposta.status).toBe(200);
    const corpo = (await resposta.json()) as Record<string, unknown>;
    expect(corpo).toEqual({
      id,
      banco: "caixa",
      formato: "ofx",
      status: "recebida",
      totalLinhas: null,
      novas: null,
      duplicadas: null,
      erros: null,
      criadaEm: expect.any(String) as string,
    });
    expect(JSON.stringify(corpo)).not.toMatch(/extratos\/|cpf-do-fulano|c1/);
  });

  it("FFN-T04-CA-14: importação de outra família, inexistente ou consulta de filho", async () => {
    const { id } = (await (await enviar()).json()) as { id: string };
    expect((await pedir(`/importacoes/${id}`, {}, ADULTO_B)).status).toBe(404);
    expect((await pedir("/importacoes/01JFFNIMP00000000000000009")).status).toBe(404);
    expect((await pedir(`/importacoes/${id}`, {}, FILHO)).status).toBe(403);
  });

  it("FFN-T04-CA-14: o erro por linha mostra só linha e motivo", async () => {
    const { id } = (await (await enviar()).json()) as { id: string };
    await db
      .prepare(
        "UPDATE importacoes SET status = 'erro', total_linhas = 3, novas = 0, duplicadas = 0, erros_json = ? WHERE id = ?",
      )
      .bind(JSON.stringify([{ linha: 2, motivo: "Data inválida." }]), id)
      .run();
    const corpo = (await (await pedir(`/importacoes/${id}`)).json()) as Record<string, unknown>;
    expect(corpo).toMatchObject({ status: "erro", totalLinhas: 3, erros: [{ linha: 2, motivo: "Data inválida." }] });
  });
});

describe("FFN-T04-CA-19 — limite por família (FFN-B-068)", () => {
  const inserir = (id: string, familia: string, status: string, criadaEm: string) =>
    db
      .prepare(
        `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, criada_por, criada_em)
         VALUES (?, ?, ?, 'caixa', 'ofx', ?, 'h', ?, 'u-adulto', ?)`,
      )
      .bind(id, familia, familia === "fam-a" ? "c1" : "c-b", `extratos/${familia}/${id}`, status, criadaEm);
  const recente = () => new Date(Date.now() - 60_000).toISOString();
  const antiga = () => new Date(Date.now() - 25 * 3_600_000).toISOString();

  it("FFN-T04-CA-19: o 4º envio com 3 em andamento recebe 429 limite, sem objeto no R2 nem linha nova", async () => {
    await db.batch(["i1", "i2", "i3"].map((id, n) => inserir(id, "fam-a", n === 0 ? "processando" : "recebida", recente())));
    const resposta = await enviar();
    expect(resposta.status).toBe(429);
    expect(await resposta.json()).toMatchObject({ codigo: "limite" });
    expect(await guardados()).toEqual([]);
    expect(await linhas("SELECT id FROM importacoes")).toHaveLength(3);
  });

  it("FFN-T04-CA-19: o 21º envio em 24 h recebe 429 mesmo com todas concluídas", async () => {
    await db.batch(Array.from({ length: 20 }, (_, n) => inserir(`c${n}`, "fam-a", "concluida", recente())));
    expect((await enviar()).status).toBe(429);
    expect(await guardados()).toEqual([]);
  });

  it("FFN-T04-CA-19: concluídas e com erro não contam como em andamento; 2 em andamento ainda passam", async () => {
    await db.batch([
      inserir("i1", "fam-a", "concluida", recente()),
      inserir("i2", "fam-a", "erro", recente()),
      inserir("i3", "fam-a", "concluida", recente()),
      inserir("i4", "fam-a", "recebida", recente()),
      inserir("i5", "fam-a", "processando", recente()),
    ]);
    expect((await enviar()).status).toBe(202);
  });

  it("FFN-T04-CA-19: 19 em 24 h ainda passam, a 20ª já recebe 429", async () => {
    await db.batch(Array.from({ length: 19 }, (_, n) => inserir(`c${n}`, "fam-a", "concluida", recente())));
    expect((await enviar()).status).toBe(202);
    expect((await enviar()).status).toBe(429);
  });

  it("FFN-T04-CA-19: o limite de uma família não afeta outra", async () => {
    await db.batch(["i1", "i2", "i3"].map((id) => inserir(id, "fam-a", "recebida", recente())));
    const formulario = new FormData();
    formulario.set("banco", "caixa");
    formulario.set("formato", "ofx");
    formulario.set("contaId", "c-b");
    formulario.set("arquivo", new File([new Uint8Array(OFX)], "a.ofx"));
    const resposta = await pedir(
      "/importacoes",
      { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: formulario },
      ADULTO_B,
    );
    expect(resposta.status).toBe(202);
  });

  it("FFN-T04-CA-19: importação com mais de 24 h não conta", async () => {
    await db.batch(["i1", "i2", "i3"].map((id) => inserir(id, "fam-a", "recebida", antiga())));
    expect((await enviar()).status).toBe(202);
  });

  it("FFN-T04-CA-19: filho continua recebendo 403, não 429", async () => {
    await db.batch(["i1", "i2", "i3"].map((id) => inserir(id, "fam-a", "recebida", recente())));
    expect((await enviar({ como: FILHO })).status).toBe(403);
  });
});

describe("FFN-T04-CA-21 — envios simultâneos (FFN-B-066)", () => {
  it("FFN-T04-CA-21: com 2 em andamento, 3 envios ao mesmo tempo aceitam 1 e recusam 2 com 429", async () => {
    const agora = new Date(Date.now() - 60_000).toISOString();
    await db.batch(
      ["i1", "i2"].map((id) =>
        db
          .prepare(
            `INSERT INTO importacoes (id, familia_id, conta_id, banco, formato, arquivo_r2_chave, hash_arquivo, status, criada_por, criada_em)
             VALUES (?, 'fam-a', 'c1', 'caixa', 'ofx', ?, 'h', 'recebida', 'u-adulto', ?)`,
          )
          .bind(id, `extratos/fam-a/${id}`, agora),
      ),
    );
    const respostas = await Promise.all([enviar(), enviar(), enviar()]);
    const status = respostas.map((r) => r.status).sort();
    expect(status).toEqual([202, 429, 429]);
    expect(await linhas("SELECT id FROM importacoes")).toHaveLength(3);
    expect(await guardados()).toHaveLength(1);
  });
});

describe("FFN-T04-CA-20 — fila indisponível (FFN-B-066)", () => {
  it("FFN-T04-CA-20: a fila falha, a resposta é 500 (erro interno) e nada fica guardado", async () => {
    filaIndisponivel = true;
    const resposta = await enviar();
    expect(resposta.status).toBe(500);
    expect(await resposta.json()).toMatchObject({ status: 500, title: "Erro interno" });
    expect(await guardados()).toEqual([]);
    expect(await linhas("SELECT id FROM importacoes")).toEqual([]);
  });
});
