---
titulo: Como importar o extrato e conciliar
papeis: [administrador, adulto]
telas: [FFN-T04, FFN-T05]
processo: FFN-PR-02
versao: 1.1
atualizado_em: 2026-12-08
---

# Como importar o extrato e conciliar

*Ainda não disponível.*

## 1. Baixe o extrato no banco
Baixe o extrato (ou a fatura do cartão) de Caixa, BrasilCard, PicPay, Mercado Pago, Itaú ou Nubank. Quando o banco oferecer, prefira o formato **OFX**; depois **CSV ou Excel**; por último **PDF**.

## 2. Importe
1. Abra **Importar**, escolha o banco e a conta.
2. Escolha o arquivo e toque em **Importar**.
3. Veja o resumo: quantas transações são novas, quantas já existiam e se houve erros.

Se você importar o mesmo arquivo de novo, nada é duplicado: as transações que já existem são ignoradas.

## Cartão de crédito
Cada compra da fatura entra como despesa, na sua categoria. O pagamento da fatura na conta corrente é uma transferência e não conta de novo como despesa. Assim, uma fatura de R$ 2.000 soma R$ 2.000 nas despesas, não R$ 4.000.

## 3. Concilie
Abra **Conciliar**. Para cada transação do extrato você pode ver:
- **Um par sugerido:** um lançamento previsto parecido (data até 5 dias do vencimento e valor com até 10% de diferença). Toque em **Confirmar** para baixar o previsto com a data do extrato. A diferença vira juros ou desconto.
- **Sem par:** toque em **Criar lançamento pago** e escolha a categoria.

## 4. Classifique
O FamFinance sugere a categoria. Se estiver errada, escolha a certa: ele aprende e acerta nas próximas vezes.

## Se algo der errado
- "Não reconhecemos o layout": confira se escolheu o banco certo e tente OFX ou CSV.
- "Descrição longa demais": a linha indicada tem um texto muito grande; confira o arquivo.
- "Identificador longo demais": o identificador de um lançamento no OFX passa de 255 caracteres; confira o arquivo ou baixe de novo no banco.
- Arquivo acima de 10 MB: baixe um período menor.
- Importar e conciliar precisam de internet; o arquivo escolhido continua na tela até a conexão voltar.

## Privacidade
O CPF e os números completos de conta que aparecerem no extrato não são guardados.
