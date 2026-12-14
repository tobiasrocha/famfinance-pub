-- FFN-04 / FFN-RF-034 - solicitacao de acesso (T-002.1). DDL de specs/04-banco-de-dados.md.
-- Retencao (specs/11-lgpd-nativa.md): pendente por 7 dias; a decisao fica na auditoria.
CREATE TABLE solicitacoes_acesso (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  email TEXT NOT NULL,           -- @pii, vindo do JWT do Access
  nome TEXT,                     -- @pii, do perfil Google quando houver
  status TEXT NOT NULL CHECK (status IN ('pendente','aprovada','rejeitada','expirada')),
  papel_concedido TEXT CHECK (papel_concedido IN ('adulto','filho')),
  decidido_por TEXT REFERENCES usuarios(id),
  decidido_em TEXT,
  criado_em TEXT NOT NULL,
  expira_em TEXT NOT NULL        -- pendente expira em 7 dias
);
CREATE UNIQUE INDEX ux_solicitacao_pendente ON solicitacoes_acesso (familia_id, email) WHERE status = 'pendente';
