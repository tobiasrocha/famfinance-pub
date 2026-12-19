/**
 * FFN-04 — Schema Drizzle (D1/SQLite) da migration `migrations/0001_fundacao.sql`.
 *
 * Espelha literalmente o DDL da migration para as tabelas da fundação:
 * `familias`, `usuarios`, `log_auditoria`, `feature_flags`, `feedback_ajuda`.
 * As demais tabelas ficam reservadas às migrations seguintes. Comentários
 * `@pii` preservados por exigência de LGPD.
 */
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

export const familias = sqliteTable("familias", {
  id: text("id").primaryKey(),
  nome: text("nome").notNull(),
  criadaEm: text("criada_em").notNull(),
  /** FFN-RF-023: % da receita do mês; nulo = sem meta. */
  metaPoupancaPercentual: integer("meta_poupanca_percentual"),
});

export const usuarios = sqliteTable(
  "usuarios",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id")
      .notNull()
      .references(() => familias.id),
    nome: text("nome").notNull(), // @pii
    email: text("email").notNull().unique(), // @pii
    papel: text("papel").notNull(),
    ativo: integer("ativo").notNull().default(1),
    criadoEm: text("criado_em").notNull(),
  },
  (tabela) => [
    check("usuarios_papel_check", sql`${tabela.papel} IN ('administrador','adulto','filho')`),
  ],
);

export const logAuditoria = sqliteTable(
  "log_auditoria",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id").notNull(),
    usuarioId: text("usuario_id").references(() => usuarios.id),
    entidade: text("entidade").notNull(),
    entidadeId: text("entidade_id").notNull(),
    acao: text("acao").notNull(),
    antesJson: text("antes_json"),
    depoisJson: text("depois_json"),
    em: text("em").notNull(),
  },
  (tabela) => [index("idx_auditoria_familia_em").on(tabela.familiaId, tabela.em)],
);

export const featureFlags = sqliteTable(
  "feature_flags",
  {
    familiaId: text("familia_id").notNull(),
    chave: text("chave").notNull(),
    ligada: integer("ligada").notNull().default(0),
    atualizadaEm: text("atualizada_em").notNull(),
  },
  (tabela) => [primaryKey({ columns: [tabela.familiaId, tabela.chave] })],
);

export const feedbackAjuda = sqliteTable("feedback_ajuda", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  artigoSlug: text("artigo_slug").notNull(),
  papel: text("papel").notNull(),
  ajudou: integer("ajudou").notNull(),
  comentario: text("comentario"),
  em: text("em").notNull(),
});

/** `migrations/0002_acesso.sql` (FFN-RF-034). */
export const solicitacoesAcesso = sqliteTable(
  "solicitacoes_acesso",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id").notNull(),
    email: text("email").notNull(), // @pii
    nome: text("nome"), // @pii
    status: text("status").notNull(),
    papelConcedido: text("papel_concedido"),
    decididoPor: text("decidido_por").references(() => usuarios.id),
    decididoEm: text("decidido_em"),
    criadoEm: text("criado_em").notNull(),
    expiraEm: text("expira_em").notNull(),
  },
  (tabela) => [
    check(
      "solicitacoes_status_check",
      sql`${tabela.status} IN ('pendente','aprovada','rejeitada','expirada')`,
    ),
    check("solicitacoes_papel_check", sql`${tabela.papelConcedido} IN ('adulto','filho')`),
    uniqueIndex("ux_solicitacao_pendente")
      .on(tabela.familiaId, tabela.email)
      .where(sql`${tabela.status} = 'pendente'`),
  ],
);

/** `migrations/0003_contas_categorias.sql` (FFN-RF-001). */
export const transferencias = sqliteTable("transferencias", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  contaOrigemId: text("conta_origem_id").notNull(),
  contaDestinoId: text("conta_destino_id").notNull(),
  valorCentavos: integer("valor_centavos").notNull(),
  data: text("data").notNull(),
  tipo: text("tipo").notNull(),
  criadoEm: text("criado_em").notNull(),
  canceladaEm: text("cancelada_em"),
});

export const contas = sqliteTable(
  "contas",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id").notNull(),
    nome: text("nome").notNull(),
    tipo: text("tipo").notNull(),
    banco: text("banco"),
    finalConta: text("final_conta"), // @sensitive
    saldoInicialCentavos: integer("saldo_inicial_centavos").notNull().default(0),
    arquivadoEm: text("arquivado_em"),
    criadoEm: text("criado_em").notNull(),
  },
  (tabela) => [
    check(
      "contas_tipo_check",
      sql`${tabela.tipo} IN ('corrente','cartao','investimento','cofrinho','cofre_fisico')`,
    ),
  ],
);

/** `migrations/0003_contas_categorias.sql` (FFN-RF-025). */
export const categorias = sqliteTable(
  "categorias",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id").notNull(),
    nome: text("nome").notNull(),
    paiId: text("pai_id").references((): AnySQLiteColumn => categorias.id),
    tipo: text("tipo").notNull(),
    arquivadoEm: text("arquivado_em"),
  },
  (tabela) => [check("categorias_tipo_check", sql`${tabela.tipo} IN ('despesa','receita')`)],
);

/** `migrations/0004_lancamentos.sql` (FFN-RF-005). */
export const parcelamentos = sqliteTable("parcelamentos", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  descricao: text("descricao").notNull(),
  totalCentavos: integer("total_centavos").notNull(),
  parcelas: integer("parcelas").notNull(),
  primeiroVencimento: text("primeiro_vencimento").notNull(),
  criadoEm: text("criado_em").notNull(),
});

/** `migrations/0004_lancamentos.sql` (FFN-RF-006). */
export const recorrencias = sqliteTable("recorrencias", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  descricao: text("descricao").notNull(),
  valorCentavos: integer("valor_centavos").notNull(),
  contaId: text("conta_id")
    .notNull()
    .references(() => contas.id),
  categoriaId: text("categoria_id")
    .notNull()
    .references(() => categorias.id),
  diaDoMes: integer("dia_do_mes").notNull(),
  inicio: text("inicio").notNull(),
  fim: text("fim"),
  ativa: integer("ativa", { mode: "boolean" }).notNull().default(true),
  criadoPor: text("criado_por")
    .notNull()
    .references(() => usuarios.id),
});

/** `migrations/0004_lancamentos.sql` (FFN-RF-002). */
export const lancamentos = sqliteTable("lancamentos", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  tipo: text("tipo").notNull(),
  estado: text("estado").notNull(),
  contaId: text("conta_id")
    .notNull()
    .references(() => contas.id),
  categoriaId: text("categoria_id").references(() => categorias.id),
  descricao: text("descricao").notNull(), // @sensitive
  descricaoBusca: text("descricao_busca").notNull(), // @sensitive
  valorCentavos: integer("valor_centavos").notNull(),
  vencimento: text("vencimento").notNull(),
  pagoEm: text("pago_em"),
  jurosDescontoCentavos: integer("juros_desconto_centavos").notNull().default(0),
  parcelamentoId: text("parcelamento_id").references(() => parcelamentos.id),
  parcelaNumero: integer("parcela_numero"),
  recorrenciaId: text("recorrencia_id").references(() => recorrencias.id),
  competencia: text("competencia"),
  origemImportacaoId: text("origem_importacao_id"),
  criadoPor: text("criado_por")
    .notNull()
    .references(() => usuarios.id),
  criadoEm: text("criado_em").notNull(),
  atualizadoEm: text("atualizado_em").notNull(),
});

/** `migrations/0006_anexos.sql` (FFN-RF-026). */
export const anexos = sqliteTable("anexos", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  lancamentoId: text("lancamento_id")
    .notNull()
    .references(() => lancamentos.id),
  r2Chave: text("r2_chave").notNull(),
  tipoMime: text("tipo_mime").notNull(),
  tamanhoBytes: integer("tamanho_bytes").notNull(),
  criadoEm: text("criado_em").notNull(),
  expiraEm: text("expira_em"),
});

/** `migrations/0007_ajustes_saldo.sql` (FFN-RF-018). */
export const ajustesSaldo = sqliteTable(
  "ajustes_saldo",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id").notNull(),
    contaId: text("conta_id")
      .notNull()
      .references(() => contas.id),
    data: text("data").notNull(),
    novoSaldoCentavos: integer("novo_saldo_centavos").notNull(),
    rendimentoCentavos: integer("rendimento_centavos").notNull(),
    criadoPor: text("criado_por")
      .notNull()
      .references(() => usuarios.id),
  },
  (tabela) => [
    check("ajustes_saldo_novo_saldo_check", sql`${tabela.novoSaldoCentavos} >= 0`),
    index("idx_ajustes_saldo_familia_conta").on(tabela.familiaId, tabela.contaId),
  ],
);

/** `migrations/0008_orcamentos.sql` (FFN-RF-015). */
export const orcamentos = sqliteTable(
  "orcamentos",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id").notNull(),
    categoriaId: text("categoria_id")
      .notNull()
      .references(() => categorias.id),
    mes: text("mes").notNull(),
    limiteCentavos: integer("limite_centavos").notNull(),
  },
  (tabela) => [
    check("orcamentos_limite_check", sql`${tabela.limiteCentavos} >= 0`),
    unique("orcamentos_familia_categoria_mes").on(tabela.familiaId, tabela.categoriaId, tabela.mes),
  ],
);

/**
 * `migrations/0009_metas.sql` (FFN-RF-017), `0010_metas_visivel_filhos.sql` (FFN-RF-023) e
 * `0011_metas_arquivada_em.sql` (FFN-RF-035).
 */
export const metas = sqliteTable(
  "metas",
  {
    id: text("id").primaryKey(),
    familiaId: text("familia_id").notNull(),
    nome: text("nome").notNull(),
    contaReservaId: text("conta_reserva_id")
      .notNull()
      .references(() => contas.id),
    valorAlvoCentavos: integer("valor_alvo_centavos").notNull(),
    prazo: text("prazo"),
    criadaEm: text("criada_em").notNull(),
    visivelFilhos: integer("visivel_filhos", { mode: "boolean" }).notNull().default(false),
    arquivadaEm: text("arquivada_em"),
  },
  (tabela) => [
    check("metas_valor_alvo_check", sql`${tabela.valorAlvoCentavos} > 0`),
    check("metas_visivel_filhos_check", sql`${tabela.visivelFilhos} IN (0, 1)`),
    index("idx_metas_familia").on(tabela.familiaId),
  ],
);

/** `migrations/0013_importacoes.sql` (FFN-RF-008). */
export const importacoes = sqliteTable("importacoes", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  contaId: text("conta_id")
    .notNull()
    .references(() => contas.id),
  banco: text("banco").notNull(),
  formato: text("formato").notNull(),
  arquivoR2Chave: text("arquivo_r2_chave"),
  hashArquivo: text("hash_arquivo"),
  status: text("status").notNull(),
  totalLinhas: integer("total_linhas"),
  novas: integer("novas"),
  duplicadas: integer("duplicadas"),
  errosJson: text("erros_json"),
  criadaPor: text("criada_por").references(() => usuarios.id),
  criadaEm: text("criada_em").notNull(),
});

/** `migrations/0013_importacoes.sql` (FFN-RF-009). */
export const transacoesImportadas = sqliteTable("transacoes_importadas", {
  id: text("id").primaryKey(),
  familiaId: text("familia_id").notNull(),
  importacaoId: text("importacao_id")
    .notNull()
    .references(() => importacoes.id),
  contaId: text("conta_id")
    .notNull()
    .references(() => contas.id),
  data: text("data").notNull(),
  valorCentavos: integer("valor_centavos").notNull(),
  descricao: text("descricao").notNull(),
  idBanco: text("id_banco"),
  chaveDuplicidade: text("chave_duplicidade").notNull(),
  categoriaSugeridaId: text("categoria_sugerida_id"),
  status: text("status").notNull(),
  lancamentoId: text("lancamento_id"),
});
