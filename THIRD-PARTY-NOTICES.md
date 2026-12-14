# Avisos de terceiros

O FamFinance usa pacotes de código aberto, todos com licença permissiva. A lista completa e atual de dependências de produção sai de `pnpm -r licenses list --prod`; a licença de cada pacote acompanha o pacote em `node_modules/`.

Resumo das dependências de produção (conferido em 2026-12-13):

| Licença | Pacotes |
|---------|---------|
| MIT | 113 pacotes (a maioria do ecossistema React, Hono e Radix) |
| Apache-2.0 | `drizzle-orm` |
| ISC | `@ungap/structured-clone` |
| 0BSD | `tslib` |
| SIL Open Font License 1.1 (OFL-1.1) | as fontes abaixo |

## Fontes (SIL Open Font License 1.1)
- **Inter** (`@fontsource-variable/inter`): Copyright The Inter Project Authors, <https://github.com/rsms/inter>.
- **Montserrat** (`@fontsource-variable/montserrat`): Copyright The Montserrat Project Authors, <https://github.com/JulietaUla/Montserrat>.

As fontes são distribuídas sob a OFL-1.1, cujo texto está em <https://openfontlicense.org> e no arquivo `LICENSE` de cada pacote `@fontsource-variable/*`. Elas não são vendidas isoladamente.

## Identidade visual
Os logos, o símbolo FF e os ícones em `assets/` são a identidade visual do FamFinance. Eles foram criados pelo autor do projeto e não estão licenciados para reuso: a licença do código (PolyForm Noncommercial) não os cobre, e o nome e a marca FamFinance são reservados.

A licença do FamFinance em si é a PolyForm Noncommercial 1.0.0 (arquivo `LICENSE`) e não se aplica a esses pacotes.
