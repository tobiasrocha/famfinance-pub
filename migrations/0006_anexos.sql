-- FFN-04 / FFN-RF-026 (T-003.26). Apenas tabela e indice novos (expand).
CREATE TABLE anexos (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  lancamento_id TEXT NOT NULL REFERENCES lancamentos(id),
  r2_chave TEXT NOT NULL,
  tipo_mime TEXT NOT NULL,
  tamanho_bytes INTEGER NOT NULL CHECK (tamanho_bytes <= 10485760),
  criado_em TEXT NOT NULL,
  expira_em TEXT                 -- @retention: NULL nos anexos desta release
);
CREATE INDEX idx_anexos_lancamento ON anexos (familia_id, lancamento_id);
