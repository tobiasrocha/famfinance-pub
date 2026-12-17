/** FFN-RF-026 / FFN-T03-CA-04 / FFN-ADR-013 — comprovantes (T-003.26). */
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Identidade } from "../../src/_plataforma/auth/identidade";
import { criarApp } from "../../src/_plataforma/http/app";
import { anexarArquivo } from "../../src/lancamentos/application/anexos";
import type { Anexo } from "../../src/lancamentos/domain/anexo";
import { criarD1DeTeste } from "../fixtures/d1";

const ADULTO = "adulto@example.com";
const FILHO = "filho@example.com";
const CHAVE = "01JFFNANEX0000000000000001";
const OUTRA = "01JFFNANEX0000000000000002";
const PDF = new TextEncoder().encode("%PDF-1.7 comprovante");
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);

let db: D1Database;
let arquivos: R2Bucket;
let encerrar: () => Promise<void>;

const pedir = (caminho: string, init: RequestInit = {}, como = ADULTO) =>
  criarApp().request(`/api/v1${caminho}`, init, {
    ENVIRONMENT: "development",
    DEV_FAKE_USER_EMAIL: como,
    DB: db,
    ARQUIVOS: arquivos,
  });

interface Envio {
  lancamento?: string;
  /** Vazia: não envia o cabeçalho. */
  chave?: string;
  origem?: string;
  como?: string;
}

function enviar(conteudo: Uint8Array, envio: Envio = {}) {
  const { lancamento = "l1", chave = CHAVE, origem = "same-origin", como = ADULTO } = envio;
  const formulario = new FormData();
  formulario.set("arquivo", new File([new Uint8Array(conteudo)], "cpf-do-fulano.pdf"));
  return pedir(
    `/lancamentos/${lancamento}/anexos`,
    {
      method: "POST",
      headers: { "sec-fetch-site": origem, ...(chave ? { "idempotency-key": chave } : {}) },
      body: formulario,
    },
    como,
  );
}

const linhas = async (sql: string) => (await db.prepare(sql).all()).results;
const guardados = async () =>
  (await arquivos.list({ prefix: "anexos/" })).objects.map((o) => o.key);

beforeAll(async () => {
  ({ db, arquivos, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

beforeEach(async () => {
  for (const chave of await guardados()) await arquivos.delete(chave);
  const usuario = (id: string, email: string, papel: string) =>
    `INSERT INTO usuarios VALUES ('${id}', 'fam-a', '${id}', '${email}', '${papel}', 1, '2026-01-01')`;
  const lancamento = (id: string) =>
    `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, descricao, descricao_busca,
       valor_centavos, vencimento, criado_por, criado_em, atualizado_em)
     VALUES ('${id}', 'fam-a', 'despesa', 'previsto', 'c1', 'Luz', 'luz', 100, '2026-12-10',
       'u-adulto', '2026-12-01', '2026-12-01')`;
  await db.batch(
    [
      "DELETE FROM anexos",
      "DELETE FROM lancamentos",
      "DELETE FROM contas",
      "DELETE FROM log_auditoria",
      "DELETE FROM usuarios",
      "DELETE FROM familias",
      "INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')",
      usuario("u-adulto", ADULTO, "adulto"),
      usuario("u-filho", FILHO, "filho"),
      "INSERT INTO contas VALUES ('c1', 'fam-a', 'Conta', 'corrente', NULL, NULL, 0, NULL, '2026-01-01')",
      lancamento("l1"),
      lancamento("l2"),
    ].map((sql) => db.prepare(sql)),
  );
});

describe("FFN-RF-026 — enviar", () => {
  it("FFN-RF-026: guarda sem o nome original e aparece no lançamento", async () => {
    const resposta = await enviar(PDF);

    expect(resposta.status).toBe(201);
    const anexo = { id: CHAVE, tipoMime: "application/pdf", tamanhoBytes: PDF.length };
    expect(await resposta.json()).toEqual({ ...anexo, lancamentoId: "l1" });
    expect(await guardados()).toEqual([`anexos/fam-a/l1/${CHAVE}`]);
    const { itens } = (await (await pedir("/lancamentos")).json()) as {
      itens: { id: string; anexos: unknown[] }[];
    };
    expect(itens.find((i) => i.id === "l1")?.anexos).toEqual([anexo]);
    expect(itens.find((i) => i.id === "l2")?.anexos).toEqual([]);
    expect(await linhas("SELECT entidade, acao FROM log_auditoria")).toEqual([
      { entidade: "anexo", acao: "criar" },
    ]);
  });

  it("FFN-T03-CA-04: acima de 10 MB é recusado e nada é guardado", async () => {
    for (const tamanho of [10_485_761, 11_000_000]) {
      const grande = new Uint8Array(tamanho);
      grande.set(PDF);

      expect((await enviar(grande)).status).toBe(413);
    }
    expect(await guardados()).toEqual([]);
    expect(await linhas("SELECT id FROM anexos")).toEqual([]);
  });

  it("FFN-RF-026: o tipo vale pelo conteúdo, não pelo nome", async () => {
    const resposta = await enviar(new TextEncoder().encode("<script>alert(1)</script>"));

    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ codigo: "tipo_arquivo" });
    expect(await guardados()).toEqual([]);
  });

  it("FFN-RF-026: no conciliado não se anexa nem se exclui", async () => {
    await enviar(PDF);
    await db.prepare("UPDATE lancamentos SET estado = 'conciliado' WHERE id = 'l1'").run();

    const novo = await enviar(JPEG, { chave: "01JFFNANEX0000000000000009" });
    const excluir = await pedir(`/anexos/${CHAVE}`, { method: "DELETE" });

    expect([novo.status, excluir.status]).toEqual([409, 409]);
    expect(await guardados()).toHaveLength(1);
  });

  it("FFN-ADR-011: repetir não duplica; a chave em outro lançamento dá conflito", async () => {
    await enviar(PDF);

    expect((await enviar(PDF)).status).toBe(200);
    expect((await enviar(PDF, { lancamento: "l2" })).status).toBe(409);
    expect(await guardados()).toHaveLength(1);
  });

  it.each([
    [{ origem: "cross-site" }, 403],
    [{ chave: "" }, 400],
    [{ lancamento: "nao-existe" }, 404],
    [{ como: FILHO }, 403],
  ])("FFN-07: recusa %o", async (opcoes, status) => {
    expect((await enviar(PDF, opcoes)).status).toBe(status);
    expect(await guardados()).toEqual([]);
  });

  it("FFN-07: sem o campo do arquivo é recusado", async () => {
    const resposta = await pedir("/lancamentos/l1/anexos", {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin", "idempotency-key": CHAVE },
      body: new FormData(),
    });

    expect(resposta.status).toBe(400);
  });
});

describe("FFN-ADR-013 — entregar e excluir", () => {
  it("FFN-ADR-013: devolve o arquivo sem cache e sem adivinhação de tipo", async () => {
    await enviar(PDF);
    await enviar(JPEG, { chave: OUTRA });

    const pdf = await pedir(`/anexos/${CHAVE}`);
    const foto = await pedir(`/anexos/${OUTRA}`);

    expect(new Uint8Array(await pdf.arrayBuffer())).toEqual(PDF);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toContain("attachment");
    expect(pdf.headers.get("x-content-type-options")).toBe("nosniff");
    expect(pdf.headers.get("cache-control")).toBe("no-store");
    expect(pdf.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(foto.headers.get("content-disposition")).toContain("inline");
    expect((await pedir(`/anexos/${CHAVE}`, {}, FILHO)).status).toBe(403);
  });

  it("FFN-RF-026: excluir apaga o registro e o arquivo", async () => {
    await enviar(PDF);

    expect((await pedir(`/anexos/${CHAVE}`, { method: "DELETE" })).status).toBe(204);

    expect(await guardados()).toEqual([]);
    expect((await pedir(`/anexos/${CHAVE}`)).status).toBe(404);
    expect((await pedir(`/anexos/${CHAVE}`, { method: "DELETE" })).status).toBe(404);
  });
});

describe("FFN-RF-026 — falhas no meio do caminho", () => {
  const adulto: Identidade = { tipo: "membro", familiaId: "f", usuarioId: "u", papel: "adulto" };
  const gravado: Anexo = {
    id: "a",
    lancamentoId: "l",
    tipoMime: "application/pdf",
    tamanhoBytes: 1,
  };

  /** `buscas`: o que cada procura pelo anexo devolve, na ordem. */
  function tentar(criar: () => Promise<boolean>, buscas: (Anexo | undefined)[] = []) {
    const apagar = vi.fn(() => Promise.resolve());
    const resultado = anexarArquivo(adulto, "a", "l", PDF, {
      anexos: {
        buscar: () => {
          const anexo = buscas.shift();
          return Promise.resolve(anexo && { anexo, chave: "k" });
        },
        doLancamentos: () => Promise.resolve([]),
        criar,
        excluir: () => Promise.resolve(),
      },
      arquivos: {
        guardar: () => Promise.resolve(),
        abrir: () => Promise.resolve(undefined),
        apagar,
      },
      lancamentos: {
        buscar: () => Promise.resolve({ id: "l" } as never),
        criar: () => Promise.resolve(true),
        alterar: () => Promise.resolve(true),
        listar: () => Promise.resolve([]),
      },
    });
    return { resultado, apagar };
  }

  it("FFN-RF-026: se o banco falha, o arquivo é apagado", async () => {
    const { resultado, apagar } = tentar(() => Promise.reject(new Error("D1")));

    await expect(resultado).rejects.toThrow("D1");
    expect(apagar).toHaveBeenCalledOnce();
  });

  it("FFN-ADR-011: quem perde a corrida mantém o arquivo", async () => {
    const { resultado, apagar } = tentar(() => Promise.resolve(false), [undefined, gravado]);

    await expect(resultado).resolves.toMatchObject({ repetida: true });
    expect(apagar).not.toHaveBeenCalled();
  });

  it("FFN-08: chave de outra família não deixa arquivo para trás", async () => {
    const { resultado, apagar } = tentar(() => Promise.resolve(false));

    await expect(resultado).rejects.toMatchObject({ codigo: "estado" });
    expect(apagar).toHaveBeenCalledOnce();
  });
});
