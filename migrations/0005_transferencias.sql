-- FFN-04 / FFN-RF-007 — transferências entre contas próprias (etapa "expand").
CREATE TABLE transferencias (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  conta_origem_id TEXT NOT NULL REFERENCES contas(id),
  conta_destino_id TEXT NOT NULL REFERENCES contas(id),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  data TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('comum','aporte_reserva','resgate_reserva','pagamento_fatura')),
  criado_em TEXT NOT NULL,
  cancelada_em TEXT
);
