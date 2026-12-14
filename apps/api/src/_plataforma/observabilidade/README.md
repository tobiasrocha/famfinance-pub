# _plataforma/observabilidade

Logger JSON estruturado: request_id, rota, status, duração. Proibido logar
e-mail, nome, payload de corpo de requisição ou qualquer valor (FFN-16).

`logger.ts` faz o log de requisição e o de erro; os logs de invocação da Cloudflare ficam
desligados no `wrangler.toml`.
