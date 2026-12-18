# test/fixtures

O seed fictício (Família Exemplo, 3 adultos, sendo um o administrador, 1
criança e as flags iniciais) fica em `scripts/seed.ts` e é aplicado no D1 local
com `pnpm db:seed` (FFN-19).

## extratos/ (FFN-B-061)
Extratos **inventados** (conta 0000000012345, CPF fictício, descrições
genéricas) nos formatos OFX, OFC, TXT e CSV, usados pelos testes dos leitores.
Extratos reais ficam só em `docs/extratos/`, que é local e nunca é versionado.
