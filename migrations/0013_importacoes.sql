-- FFN-B-062 / FFN-RF-008 e FFN-RF-009. Apenas tabelas e indices novos (expand).
CREATE TABLE importacoes (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  conta_id TEXT NOT NULL REFERENCES contas(id),
  banco TEXT NOT NULL,
  formato TEXT NOT NULL CHECK (formato IN ('ofx','ofc','txt','csv','pdf','pluggy')),
  arquivo_r2_chave TEXT,         -- @retention 13 meses; nulo depois de apagado
  hash_arquivo TEXT,             -- SHA-256 do conteudo; nulo na sincronizacao (FFN-23)
  status TEXT NOT NULL CHECK (status IN ('recebida','processando','concluida','erro')),
  total_linhas INTEGER,
  novas INTEGER,
  duplicadas INTEGER,
  erros_json TEXT,               -- so linha e motivo, nunca o conteudo da linha
  criada_por TEXT REFERENCES usuarios(id),
  criada_em TEXT NOT NULL
);
CREATE INDEX idx_importacoes_familia ON importacoes (familia_id, criada_em);
CREATE TABLE transacoes_importadas (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  importacao_id TEXT NOT NULL REFERENCES importacoes(id),
  conta_id TEXT NOT NULL REFERENCES contas(id),
  data TEXT NOT NULL,
  valor_centavos INTEGER NOT NULL,   -- negativo = saida
  descricao TEXT NOT NULL,           -- @sensitive; CPF e numeros completos sao removidos
  id_banco TEXT,
  chave_duplicidade TEXT NOT NULL,   -- SHA-256 de conta, data, valor, documento, historico e ocorrencia (FFN-RN-001)
  categoria_sugerida_id TEXT REFERENCES categorias(id),
  status TEXT NOT NULL CHECK (status IN ('nova','sugerida','conciliada','classificada','ignorada')),
  lancamento_id TEXT REFERENCES lancamentos(id),
  UNIQUE (familia_id, chave_duplicidade)
);
CREATE INDEX idx_transacoes_importadas_importacao ON transacoes_importadas (familia_id, importacao_id);
