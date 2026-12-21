/** Rotas de importação: receber o arquivo e consultar o andamento (FFN-B-062). */
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { exigirAdulto } from "../../_plataforma/auth/identidade";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { criarConsultaContas } from "../../contas";
import { criarArmazenamentoR2 } from "../adapters/armazenamento-r2";
import { criarFilaImportacoes } from "../adapters/fila-importacoes";
import { criarRepositorioImportacoes } from "../adapters/repositorio-importacoes-d1";
import { consultarImportacao } from "../application/consultar-importacao";
import { receberImportacao } from "../application/receber-importacao";
import { verificarLimite } from "../application/verificar-limite";
import type { MensagemImportacao } from "../domain/importacao";
import { MAX_BYTES } from "../domain/ler-extrato";

// A folga é para o envelope do formulário; o arquivo é conferido no caso de uso.
const limite = bodyLimit({
  maxSize: MAX_BYTES + 64 * 1024,
  onError: () => problema(413, "arquivo_grande"),
});

const texto = (valor: unknown): string | undefined => (typeof valor === "string" ? valor : undefined);

// O middleware de autenticação já exigiu o D1; o R2 e a fila são declarados no wrangler.toml.
const importacoes = (c: Context<AmbienteApp>) => criarRepositorioImportacoes(c.env.DB as D1Database);

export function registrarRotasImportacoes(app: Hono<AmbienteApp>): void {
  app.post("/api/v1/importacoes", limite, async (c) => {
    // O papel é checado antes de ler o corpo (FFN-T04-CA-11).
    exigirAdulto(c.get("identidade"));
    // Formulário não passa pelo `lerCorpo`: contra CSRF, exige a mesma origem.
    const mesmaOrigem =
      c.req.header("sec-fetch-site") === "same-origin" ||
      c.req.header("origin") === new URL(c.req.url).origin;
    if (!mesmaOrigem) return problema(403);
    // Antes do corpo: nada é lido, guardado nem gravado acima do limite (FFN-T04-CA-19).
    await verificarLimite(c.get("identidade"), { importacoes: importacoes(c) });
    const corpo: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
    const { arquivo } = corpo;
    const banco = texto(corpo.banco);
    const formato = texto(corpo.formato);
    const contaId = texto(corpo.contaId);
    if (!(arquivo instanceof File) || !banco || !formato || !contaId) return problema(400, "validacao");

    const receber = comAuditoria(
      { entidade: "importacao", acao: "criar" },
      criarRepositorioAuditoria(c.env.DB as D1Database),
      receberImportacao,
    );
    const { id, status } = await receber(
      c.get("identidade"),
      { contaId, banco, formato, conteudo: new Uint8Array(await arquivo.arrayBuffer()) },
      {
        importacoes: importacoes(c),
        arquivos: criarArmazenamentoR2(c.env.ARQUIVOS as R2Bucket),
        contas: criarConsultaContas(c.env.DB as D1Database),
        fila: criarFilaImportacoes(c.env.FILA_IMPORTACOES as Queue<MensagemImportacao>),
      },
    );
    return c.json({ id, status }, 202);
  });

  app.get("/api/v1/importacoes/:id", async (c) =>
    c.json(
      await consultarImportacao(c.get("identidade"), c.req.param("id"), {
        importacoes: importacoes(c),
      }),
    ),
  );
}
