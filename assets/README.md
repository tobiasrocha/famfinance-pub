# Assets da marca — FamFinance

Arquivos da marca em `marca/` (nomes originais) e ícones gerados a partir do símbolo FF em `icones/`. Cores e fontes em `apps/web/design-tokens.json`.

## marca/ (oficiais; não recolorir nem distorcer)
| Arquivo | Uso |
|---------|-----|
| `famfinance-logo-dark-transparent.png` | Horizontal com subtítulo, sobre fundo escuro |
| `famfinance-logo-dark-sem-subtitulo-transparent.png` | Cabeçalho compacto no tema escuro |
| `famfinance-logo-light-transparent.png` | Horizontal com subtítulo, sobre fundo claro |
| `famfinance-logo-light-sem-subtitulo-transparent.png` | Cabeçalho compacto no tema claro |
| `famfinance-simbolo-ff-transparent.png`, `famfinance-simbolo-ff-light-transparent.png` | Símbolo FF recortado |
| `famfinance-simbolo-ff-1024x1024-transparent.png` | Origem dos ícones do PWA e do favicon |
| `famfinance-simbolo-ff-1024x1024-fundo-claro.png`, `...-fundo-escuro.png` | Ícone com fundo |
| `famfinance-logo-dark-bg-2576x1438.png`, `famfinance-logo-light-bg-branco-2576x1438.png`, `famfinance-logo-light-bg-offwhite-2576x1438.png` | Telas de abertura e compartilhamento |
| `apple-touch-icon-light.png` | Ícone de 180 px para iOS |

## icones/ (gerados)
`icon-192.png`, `icon-512.png` (PWA, com transparência) · `maskable-192.png`, `maskable-512.png` (PWA maskable, fundo `#0A1A36`, símbolo na zona segura) · `favicon.ico`, `favicon-16.png`, `favicon-32.png`, `favicon-48.png` · `apple-touch-icon.png` (180 px) · `og-image-1200x630.png` (compartilhamento).

## Pendências
- [DÚVIDA] SVG do logo e do símbolo: não recebido. Os PNGs bastam para o MVP; um SVG melhora nitidez em telas grandes e na impressão.
- [VERIFICAR] Peso dos PNGs de 2576×1438 no carregamento: use as versões transparentes no app e as grandes só em telas de abertura e Open Graph.
- Fontes (Montserrat e Inter, licença OFL): baixar do Google Fonts e hospedar no build [VERIFICAR].
