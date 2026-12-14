/** Rotas de anexos. */
import { ehUlid } from "@famfinance/core";
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { comAuditoria } from "../../_plataforma/auditoria/decorator";
import { criarRepositorioAuditoria } from "../../_plataforma/auditoria/repositorio-auditoria-d1";
import { problema } from "../../_plataforma/erros/problema";
import type { AmbienteApp } from "../../_plataforma/http/app";
import { criarArmazenamentoR2 } from "../adapters/armazenamento-r2";
import { criarRepositorioAnexos } from "../adapters/repositorio-anexos-d1";
import { criarRepositorioLancamentos } from "../adapters/repositorio-lancamentos-d1";
import { anexarArquivo, excluirAnexo, obterAnexo } from "../application/anexos";
import { LIMITE_ANEXO_BYTES, type TipoMime } from "../domain/anexo";

const EXTENSOES: Record<TipoMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

// A folga é para o envelope do formulário; o arquivo é conferido no caso de uso.
const limite = bodyLimit({
  maxSize: LIMITE_ANEXO_BYTES + 64 * 1024,
  onError: () => problema(413, "arquivo_grande"),
});

// O middleware de autenticação já exigiu o D1; o R2 é declarado no wrangler.toml.
const dependencias = (c: Context<AmbienteApp>) => ({
  anexos: criarRepositorioAnexos(c.env.DB as D1Database),
  arquivos: criarArmazenamentoR2(c.env.ARQUIVOS as R2Bucket),
});

const auditoria = (c: Context<AmbienteApp>) => criarRepositorioAuditoria(c.env.DB as D1Database);

export function registrarRotasAnexos(app: Hono<AmbienteApp>): void {
  app.post("/api/v1/lancamentos/:id/anexos", limite, async (c) => {
    // Formulário não passa pelo `lerCorpo`: contra CSRF, exige a chave e a mesma origem.
    const mesmaOrigem =
      c.req.header("sec-fetch-site") === "same-origin" ||
      c.req.header("origin") === new URL(c.req.url).origin;
    if (!mesmaOrigem) return problema(403);
    const id = c.req.header("idempotency-key");
    if (id === undefined || !ehUlid(id)) return problema(400);
    const corpo: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
    const arquivo = corpo.arquivo;
    if (!(arquivo instanceof File)) return problema(400);

    let status: 200 | 201 = 201;
    const anexar = comAuditoria(
      { entidade: "anexo", acao: "criar" },
      auditoria(c),
      async (...args: Parameters<typeof anexarArquivo>) => {
        const mudanca = await anexarArquivo(...args);
        if (mudanca.repetida) status = 200;
        return mudanca;
      },
    );
    const anexo = await anexar(
      c.get("identidade"),
      id,
      c.req.param("id"),
      new Uint8Array(await arquivo.arrayBuffer()),
      { ...dependencias(c), lancamentos: criarRepositorioLancamentos(c.env.DB as D1Database) },
    );
    return c.json(anexo, status);
  });

  app.get("/api/v1/anexos/:id", async (c) => {
    const { anexo, conteudo } = await obterAnexo(
      c.get("identidade"),
      c.req.param("id"),
      dependencias(c),
    );
    // PDF é baixado; foto pode abrir na tela. CSP, nosniff e no-store vêm do app.
    const modo = anexo.tipoMime === "application/pdf" ? "attachment" : "inline";
    return new Response(conteudo, {
      headers: {
        "content-type": anexo.tipoMime,
        "content-length": String(anexo.tamanhoBytes),
        "content-disposition": `${modo}; filename="comprovante.${EXTENSOES[anexo.tipoMime]}"`,
      },
    });
  });

  app.delete("/api/v1/anexos/:id", async (c) => {
    const excluir = comAuditoria(
      { entidade: "anexo", acao: "excluir" },
      auditoria(c),
      excluirAnexo,
    );
    await excluir(c.get("identidade"), c.req.param("id"), {
      ...dependencias(c),
      lancamentos: criarRepositorioLancamentos(c.env.DB as D1Database),
    });
    return c.body(null, 204);
  });
}
