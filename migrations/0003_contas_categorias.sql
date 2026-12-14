-- FFN-04 / FFN-RF-001 e FFN-RF-025 (T-003.4). Apenas tabelas novas (expand).
CREATE TABLE contas (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('corrente','cartao','investimento','cofrinho','cofre_fisico')),
  banco TEXT,                    -- caixa, brasilcard, picpay, mercadopago, itau, nubank
  final_conta TEXT,              -- @sensitive: apenas os 4 ultimos digitos
  saldo_inicial_centavos INTEGER NOT NULL DEFAULT 0,
  arquivado_em TEXT,
  criado_em TEXT NOT NULL
);
CREATE TABLE categorias (
  id TEXT PRIMARY KEY,
  familia_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  pai_id TEXT REFERENCES categorias(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('despesa','receita')),
  arquivado_em TEXT
);
