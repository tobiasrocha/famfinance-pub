# Como contribuir — FamFinance

O projeto é de uso familiar e a licença é não comercial (veja [LICENSE](LICENSE)). Correções e sugestões são bem-vindas por issue ou pull request.

1. **Uma tarefa, um PR pequeno.** Branch `feat/`, `fix/` ou `chore/` com a descrição curta.
2. **Testes primeiro.** Cada comportamento novo tem teste; o teste falha antes do código.
3. **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`), validados pelo commitlint. O release-please só lê `feat` e `fix` para gerar versão.
4. **Antes do PR:** `pnpm lint`, `pnpm typecheck`, `pnpm depcruise` e `pnpm test`; `pnpm test:e2e` se a tarefa muda tela.
5. **No PR:** siga o `PULL_REQUEST_TEMPLATE.md` (segurança, LGPD, acessibilidade, responsividade, ajuda, migrations).
6. **Ajuda do usuário:** mudou uma tela ou regra? Atualize o artigo em `content/ajuda/` no mesmo PR.
7. **Cores e fontes** só pelos tokens de `apps/web/design-tokens.json`.
8. **Nunca** coloque segredos, extratos reais ou dados pessoais no repositório.

Dinheiro é sempre inteiro em centavos, e todo acesso a dados filtra por família. Deploy de produção é feito pelo administrador, no workflow `cd` (manual).
