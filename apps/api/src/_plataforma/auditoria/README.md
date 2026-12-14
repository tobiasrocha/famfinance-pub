# _plataforma/auditoria

Interceptor de caso de uso: grava log_auditoria em toda alteração
(antes/depois).

`decorator.ts` envolve o caso de uso, que devolve `{ entidadeId, antes, depois }`;
`repositorio-auditoria-d1.ts` grava e lê a tabela.
