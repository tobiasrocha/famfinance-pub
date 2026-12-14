# Política de segurança — FamFinance

O sistema guarda dados financeiros de uma família, inclusive de menores. Levamos a sério qualquer falha que os exponha.

## Como reportar uma vulnerabilidade
Use o **relato privado de vulnerabilidade** do GitHub: aba *Security* → *Report a vulnerability*. Não abra issue pública e não inclua dados reais, valores, extratos ou capturas de tela com informações pessoais.

## O que esperar
Confirmação em até 3 dias e correção priorizada pela gravidade. Incidentes com dados pessoais seguem o procedimento de resposta do projeto.

## Regras do repositório
- Nenhum segredo no código: valores de produção ficam só em secrets do ambiente `production` do GitHub e do Worker.
- Extratos e arquivos de teste só com dados fictícios ou mascarados.
- Deploy de produção e merge na `main` apenas pelo administrador.
