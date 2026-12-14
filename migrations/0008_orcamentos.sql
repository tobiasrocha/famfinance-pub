-- FFN-04 / FFN-RF-015 — orçamento por categoria e mês (etapa "expand").
CREATE TABLE orcamentos (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  categoria_id TEXT NOT NULL REFERENCES categorias(id),
  mes TEXT NOT NULL,             -- YYYY-MM
  limite_centavos INTEGER NOT NULL CHECK (limite_centavos >= 0),
  UNIQUE (familia_id, categoria_id, mes)
);
