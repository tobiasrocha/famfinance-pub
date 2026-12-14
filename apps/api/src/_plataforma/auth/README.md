# _plataforma/auth

Middleware Hono que valida `Cf-Access-Jwt-Assertion` e mapeia e-mail -> usuário
e papel (FFN-ADR-005, FFN-RF-033, T-001.5). A identidade fica em
`c.get("identidade")`; a checagem de papel é de cada caso de uso.

Pendente: exigir login por Google para o administrador (FFN-ADR-005,
[VERIFICAR] qual claim do Access informa o método).
