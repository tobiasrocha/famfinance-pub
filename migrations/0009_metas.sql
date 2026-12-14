-- FFN-04 / FFN-RF-017 — metas ligadas a contas de reserva (etapa "expand").
CREATE TABLE metas (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  conta_reserva_id TEXT NOT NULL REFERENCES contas(id),
  valor_alvo_centavos INTEGER NOT NULL CHECK (valor_alvo_centavos > 0),
  prazo TEXT,                    -- YYYY-MM
  criada_em TEXT NOT NULL
);
CREATE INDEX idx_metas_familia ON metas (familia_id);
