-- FFN-04 — migration inicial (Release 0.1 "Fundação").
-- DDL retirado literalmente de specs/04-banco-de-dados.md / specs/planos/T-001-plan.md
-- (seção 3. Migrations), sem alterações de colunas/tipos (T-001.3).
-- Imutável: qualquer ajuste futuro entra em nova migration (expand -> migrate -> contract).

CREATE TABLE familias (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  criada_em TEXT NOT NULL
);

CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL REFERENCES familias(id),
  nome TEXT NOT NULL,            -- @pii
  email TEXT NOT NULL UNIQUE,    -- @pii
  papel TEXT NOT NULL CHECK (papel IN ('administrador','adulto','filho')),
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL
);

CREATE TABLE log_auditoria (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  usuario_id TEXT REFERENCES usuarios(id),
  entidade TEXT NOT NULL,
  entidade_id TEXT NOT NULL,
  acao TEXT NOT NULL,
  antes_json TEXT,
  depois_json TEXT,
  em TEXT NOT NULL
);
CREATE INDEX idx_auditoria_familia_em ON log_auditoria (familia_id, em);

CREATE TABLE feature_flags (
  familia_id TEXT NOT NULL,
  chave TEXT NOT NULL,
  ligada INTEGER NOT NULL DEFAULT 0,
  atualizada_em TEXT NOT NULL,
  PRIMARY KEY (familia_id, chave)
);

CREATE TABLE feedback_ajuda (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  artigo_slug TEXT NOT NULL,
  papel TEXT NOT NULL,
  ajudou INTEGER NOT NULL,
  comentario TEXT,
  em TEXT NOT NULL
);
