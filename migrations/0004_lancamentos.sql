-- FFN-04 / FFN-RF-002 (T-003.8). Apenas tabelas novas (expand). As tres juntas porque
-- lancamentos referencia as outras duas.
CREATE TABLE parcelamentos (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  descricao TEXT NOT NULL,
  total_centavos INTEGER NOT NULL,
  parcelas INTEGER NOT NULL CHECK (parcelas >= 2),
  primeiro_vencimento TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
CREATE TABLE recorrencias (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  descricao TEXT NOT NULL,
  valor_centavos INTEGER NOT NULL,
  conta_id TEXT NOT NULL REFERENCES contas(id),
  categoria_id TEXT NOT NULL REFERENCES categorias(id),
  dia_do_mes INTEGER NOT NULL CHECK (dia_do_mes BETWEEN 1 AND 31),
  inicio TEXT NOT NULL,
  fim TEXT,
  ativa INTEGER NOT NULL DEFAULT 1,
  criado_por TEXT NOT NULL REFERENCES usuarios(id)
);
CREATE TABLE lancamentos (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('despesa','receita')),
  estado TEXT NOT NULL CHECK (estado IN ('previsto','pago','conciliado','cancelado')),
  conta_id TEXT NOT NULL REFERENCES contas(id),
  categoria_id TEXT REFERENCES categorias(id),
  descricao TEXT NOT NULL,       -- @sensitive
  descricao_busca TEXT NOT NULL, -- @sensitive; minusculas sem acentos
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  vencimento TEXT NOT NULL,
  pago_em TEXT,
  juros_desconto_centavos INTEGER NOT NULL DEFAULT 0,
  parcelamento_id TEXT REFERENCES parcelamentos(id),
  parcela_numero INTEGER,
  recorrencia_id TEXT REFERENCES recorrencias(id),
  competencia TEXT,              -- YYYY-MM da ocorrencia recorrente (FFN-ADR-010)
  origem_importacao_id TEXT,
  criado_por TEXT NOT NULL REFERENCES usuarios(id),
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX idx_lancamentos_familia_venc ON lancamentos (familia_id, vencimento);
CREATE INDEX idx_lancamentos_familia_estado ON lancamentos (familia_id, estado, vencimento);
CREATE INDEX idx_lancamentos_categoria_mes ON lancamentos (familia_id, categoria_id, vencimento);
CREATE UNIQUE INDEX ux_lancamento_competencia ON lancamentos (recorrencia_id, competencia)
  WHERE recorrencia_id IS NOT NULL;
