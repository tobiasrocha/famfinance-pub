/** FFN-RF-034 e FFN-LGPD — retenção de 30 dias dos pedidos de acesso (T-002.8). */
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { criarRepositorioRetencaoAcesso } from "../../src/administracao/adapters/repositorio-retencao-acesso";
import { limparSolicitacoesAcessoAntigas } from "../../src/administracao/application/limpar-solicitacoes-acesso-antigas";
import worker from "../../src/index";
import { criarD1DeTeste } from "../fixtures/d1";

const AGORA = new Date("2026-12-10T12:00:00.000Z");
const dias = (n: number) => new Date(AGORA.getTime() + n * 86_400_000).toISOString();

let db: D1Database;
let encerrar: () => Promise<void>;

const sql = (texto: string) => db.prepare(texto);
const ids = async () =>
  (await sql("SELECT id FROM solicitacoes_acesso ORDER BY id").all<{ id: string }>()).results.map(
    (l) => l.id,
  );

function pedido(
  id: string,
  status: string,
  { decidido, expira, familia = "fam-a" }: { decidido?: string; expira: string; familia?: string },
) {
  return sql(
    `INSERT INTO solicitacoes_acesso (id, familia_id, email, nome, status, decidido_em, criado_em, expira_em)
     VALUES (?1, ?2, ?3, 'Fulano Secreto', ?4, ?5, '2026-01-01T00:00:00.000Z', ?6)`,
  ).bind(id, familia, `${id}@example.com`, status, decidido ?? null, expira);
}

const limpar = () => limparSolicitacoesAcessoAntigas(criarRepositorioRetencaoAcesso(db), () => AGORA);

beforeAll(async () => {
  ({ db, encerrar } = await criarD1DeTeste());
}, 120_000);

afterAll(async () => {
  await encerrar();
});

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await db.batch([
    sql("DELETE FROM log_auditoria"),
    sql("DELETE FROM solicitacoes_acesso"),
    sql("DELETE FROM usuarios"),
    sql("DELETE FROM familias"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-a', 'Família A', '2026-01-01')"),
    sql("INSERT INTO familias (id, nome, criada_em) VALUES ('fam-b', 'Família B', '2026-01-01')"),
    sql(
      "INSERT INTO usuarios VALUES ('u-admin', 'fam-a', 'Admin', 'admin@example.com', 'administrador', 1, '2026-01-01')",
    ),
    pedido("a-velha", "aprovada", { decidido: dias(-31), expira: dias(-24) }),
    pedido("a-nova", "aprovada", { decidido: dias(-29), expira: dias(-24) }),
    pedido("r-velha", "rejeitada", { decidido: dias(-45), expira: dias(-40), familia: "fam-b" }),
    pedido("r-nova", "rejeitada", { decidido: dias(-1), expira: dias(6) }),
    pedido("e-velha", "expirada", { expira: dias(-31) }),
    pedido("e-nova", "expirada", { expira: dias(-29) }),
    pedido("p-vigente", "pendente", { expira: dias(3) }),
    pedido("p-vencida-recente", "pendente", { expira: dias(-2) }),
    pedido("p-vencida-velha", "pendente", { expira: dias(-40) }),
  ]);
});

describe("FFN-RF-034 / FFN-LGPD — retenção de pedidos de acesso", () => {
  it("FFN-LGPD: apaga decidida ou expirada com mais de 30 dias, de qualquer família", async () => {
    const apagados = await limpar();

    const restantes = await ids();
    expect(restantes).not.toContain("a-velha");
    expect(restantes).not.toContain("r-velha");
    expect(restantes).not.toContain("e-velha");
    expect(apagados).toBe(4);
  });

  it("FFN-LGPD: mantém decidida ou expirada com menos de 30 dias", async () => {
    await limpar();

    expect(await ids()).toEqual(
      expect.arrayContaining(["a-nova", "r-nova", "e-nova", "p-vencida-recente"]),
    );
  });

  it("FFN-LGPD: mantém pendente vigente; pendente vencida há mais de 30 dias é apagada", async () => {
    await limpar();

    const restantes = await ids();
    expect(restantes).toContain("p-vigente");
    expect(restantes).not.toContain("p-vencida-velha");
  });

  it("FFN-RF-034: pedido de menos de 30 dias segue valendo para a regra de 1 por e-mail em 24 h", async () => {
    await limpar();

    expect(await ids()).toEqual(["a-nova", "e-nova", "p-vencida-recente", "p-vigente", "r-nova"]);
  });

  it("FFN-LGPD: não toca na auditoria nem nos usuários", async () => {
    await sql(
      `INSERT INTO log_auditoria (id, familia_id, usuario_id, entidade, entidade_id, acao, em)
       VALUES ('log1', 'fam-a', 'u-admin', 'solicitacao_acesso', 'a-velha', 'autorizar', '2026-01-01')`,
    ).run();

    await limpar();

    const auditoria = await sql("SELECT COUNT(*) AS n FROM log_auditoria").first<{ n: number }>();
    const usuarios = await sql("SELECT COUNT(*) AS n FROM usuarios").first<{ n: number }>();
    expect(auditoria?.n).toBe(1);
    expect(usuarios?.n).toBe(1);
  });

  it("FFN-LGPD: é idempotente", async () => {
    await limpar();
    const antes = await ids();

    expect(await limpar()).toBe(0);
    expect(await ids()).toEqual(antes);
  });
});

describe("FFN-LGPD — Cron", () => {
  const ambiente = () => ({ DB: db, ARQUIVOS: {} as never });

  it("FFN-LGPD: o agendamento roda a retenção e o log só traz contagem e duração", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((t: string) => {
      logs.push(t);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);

    await worker.scheduled(undefined, ambiente()).catch(() => undefined);
    vi.useRealTimers();

    expect(await ids()).not.toContain("a-velha");
    const registro = logs.map((l) => JSON.parse(l) as Record<string, unknown>).find(
      (l) => l.rotina === "retencao_acesso",
    );
    expect(Object.keys(registro ?? {}).sort()).toEqual(["apagados", "duracao_ms", "rotina"]);
    expect(logs.join("")).not.toMatch(/example\.com|Fulano/);
  });

  it("FFN-LGPD: se o backup falha, a retenção roda; se a retenção falha, o backup roda", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    // Sem ARQUIVOS o backup falha; a retenção ainda apaga.
    await expect(worker.scheduled(undefined, { DB: db })).rejects.toThrow();
    expect(await ids()).not.toContain("e-velha");

    // Banco sem a tabela: a retenção falha, e as demais rotinas precisam ter sido tentadas.
    const chamadas: string[] = [];
    const falho = {
      prepare: (consulta: string) => {
        chamadas.push(consulta);
        throw new Error("falha");
      },
    } as unknown as D1Database;
    await expect(worker.scheduled(undefined, { DB: falho, ARQUIVOS: {} as never })).rejects.toThrow();
    expect(chamadas.some((c) => c.includes("solicitacoes_acesso"))).toBe(true);
  });

  it("FFN-LGPD: falha da retenção não aparece com e-mail ou nome", async () => {
    const erros: string[] = [];
    vi.spyOn(console, "error").mockImplementation((t: string) => {
      erros.push(t);
    });
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    await worker.scheduled(undefined, { DB: db }).catch(() => undefined);

    expect(erros.join("")).not.toMatch(/example\.com|Fulano/);
  });
});
