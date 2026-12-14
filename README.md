# FamFinance

Gestão financeira de uma família, para substituir a planilha: receitas e despesas, contas e cartões, importação de extratos, orçamento e metas, reservas, lembretes e relatórios. Funciona como PWA e também offline para o lançamento rápido de despesas.

> Projeto de uso familiar, aberto para leitura e estudo. Não é um serviço hospedado para terceiros.

## Stack
- Um único Cloudflare Worker: API [Hono](https://hono.dev) em `/api/v1/*` e PWA React com Vite, Tailwind e shadcn/ui.
- D1 (SQLite) com Drizzle, R2 para anexos, Queues e Cron.
- Autenticação pelo Cloudflare Access, com os papéis `administrador`, `adulto` e `filho`.
- TypeScript estrito, pnpm, Vitest e Playwright.
- Clean Architecture: o domínio (`packages/core`) não depende de framework.

## Estrutura
| Pasta | Conteúdo |
|-------|----------|
| `apps/api` | API e Worker |
| `apps/web` | PWA |
| `packages/core` | Regras de domínio |
| `migrations/` | Migrations do D1 (imutáveis) |
| `e2e/` | Testes de ponta a ponta, com axe |
| `content/ajuda/` | Central de Ajuda, por papel |
| `scripts/` | Seed, geração do `wrangler.toml` e backup |

## Rodar localmente
Requisitos: Node 22.18 ou mais novo e pnpm.

```
pnpm install
node scripts/gerar-wrangler-toml.ts --ficticio
pnpm db:migrate:local
pnpm db:seed
pnpm dev
```

O `wrangler.toml` real não é versionado: o `--ficticio` cria um com valores de exemplo, só para desenvolvimento. Em produção o CD o gera a partir de secrets.

Verificações: `pnpm lint`, `pnpm typecheck`, `pnpm depcruise`, `pnpm test` e `pnpm test:e2e`.

## Contribuir e segurança
Veja [CONTRIBUTING.md](CONTRIBUTING.md) e [SECURITY.md](SECURITY.md). Nunca inclua dados reais, extratos ou segredos.

## Licença
[PolyForm Noncommercial License 1.0.0](LICENSE): uso, estudo e modificação para fins não comerciais. O nome e a marca FamFinance são reservados.
