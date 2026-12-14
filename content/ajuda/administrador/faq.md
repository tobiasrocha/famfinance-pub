---
titulo: Perguntas frequentes — administrador
papeis: [administrador]
telas: [FFN-T10]
versao: 1.4
atualizado_em: 2026-12-10
---

# Perguntas frequentes — administrador

## Entrar
**Apareceu "Entre com Google". O que faço?**
O FamFinance só aceita a entrada por Google. Se a tela de login oferecer um código por e-mail, a configuração do Access precisa ser revista (`docs/acesso-cloudflare.md`). Toque em **Sair**, abra o endereço de novo e escolha **Entrar com Google**.

**Preciso ativar a verificação em duas etapas?**
Sim, na sua conta Google. O FamFinance não consegue verificar se ela está ativa, então confira você mesmo nas configurações de segurança do Google.

**Fiquei sem acesso ao app. Como recupero?**
O login do painel Cloudflare é independente do FamFinance. Quem é dono da conta Cloudflare pode ajustar a configuração de acesso pelo painel; o roteiro está em `docs/acesso-cloudflare.md`.

## Membros
**O que um filho consegue ver?**
Só o resumo da família (quanto foi poupado e o progresso das metas visíveis) e a Central de Ajuda. Não vê lançamentos, contas nem relatórios.

**Cadastrei alguém e a pessoa não consegue entrar.**
Confira se o e-mail cadastrado é exatamente o da conta Google que ela usa. O FamFinance não envia convite.

**Um membro perdeu o acesso ao Google ou ao e-mail. O que faço?**
Em **Configurações → Membros**, edite o e-mail do membro. Não há senha para redefinir.

**Recebi um pedido de acesso de alguém que não conheço.**
Toque em **Rejeitar**. Enquanto o pedido não for autorizado, a pessoa não vê nenhum dado da família, e o pedido é apagado 30 dias depois.

**Perdi o meu próprio acesso. E agora?**
Se houver outro administrador, peça para ele atualizar o seu e-mail em **Configurações → Membros**. Se não houver, fale com quem cuida da parte técnica do sistema.

## Dados
**Com que frequência o FamFinance faz backup?**
Todo dia, automaticamente, do banco de dados. Os arquivos anexados não entram nessa cópia.

**Por quanto tempo ficam os arquivos originais dos extratos?**
13 meses. Os lançamentos ficam enquanto a família usar o sistema.

**Posso apagar só os dados de um membro?**
Você pode desativar o membro. A exclusão completa só vale para toda a família.

## Funcionamento
**Recebi um e-mail de alerta do sistema. O que faço?**
*Alertas e a aba Status ainda não estão disponíveis.* Abra **Configurações → Status**, veja qual rotina falhou e, se não se resolver, avise quem cuida da parte técnica.

**Por que um adulto não recebe os lembretes por notificação no celular?**
*Lembretes ainda não disponíveis.* O app precisa estar instalado na tela inicial e a notificação autorizada no aparelho. No iPhone, isso exige o app instalado. Enquanto isso, o e-mail continua funcionando.

## Privacidade
**Onde ficam os dados?**
Em servidores da Cloudflare, que podem estar fora do Brasil. Veja [Privacidade e dados](../comum/privacidade-e-dados.md).
