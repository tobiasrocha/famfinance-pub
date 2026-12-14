-- FFN-04 / FFN-RF-018 — ajuste de saldo das reservas, com o rendimento (etapa "expand").
CREATE TABLE ajustes_saldo (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  conta_id TEXT NOT NULL REFERENCES contas(id),
  data TEXT NOT NULL,
  novo_saldo_centavos INTEGER NOT NULL CHECK (novo_saldo_centavos >= 0),
  rendimento_centavos INTEGER NOT NULL,
  criado_por TEXT NOT NULL REFERENCES usuarios(id)
);
CREATE INDEX idx_ajustes_saldo_familia_conta ON ajustes_saldo (familia_id, conta_id);
