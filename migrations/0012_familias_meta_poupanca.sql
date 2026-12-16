-- FFN-B-048 / FFN-RF-023 — meta de poupança da família em % da receita (etapa "expand"; nula = sem meta).
ALTER TABLE familias ADD COLUMN meta_poupanca_percentual INTEGER CHECK (meta_poupanca_percentual BETWEEN 1 AND 100);
