# _plataforma/http

Fábrica do app Hono (`criarApp`) e rotas de infraestrutura que não pertencem a
nenhum módulo de negócio (ex.: `GET /api/v1/saude`).

`app.ts` chega em T-001.2 só com a rota de saúde; o middleware de autenticação
(`_plataforma/auth`) e as rotas dos módulos `administracao`/`ajuda` se
registram aqui a partir de T-001.5 em diante.
