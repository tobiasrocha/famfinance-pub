/**
 * Resiliência compartilhada das chamadas ao Cloudflare Access (JWKS e get-identity):
 * timeout, uma nova tentativa e circuit breaker. Cada chamada de `comResiliencia`
 * tem seu próprio estado de circuito. Não registra URL, token nem e-mail.
 */

const TIMEOUT_MS = 2_000;
const TENTATIVAS = 2;
const FALHAS_PARA_ABRIR = 3;
const CIRCUITO_ABERTO_MS = 30_000;

export const TIMEOUT_TOTAL_MS = TIMEOUT_MS * TENTATIVAS;

export class AccessIndisponivel extends Error {
  override name = "AccessIndisponivel";
}

export interface OpcoesResiliencia {
  /** Texto do erro quando as tentativas se esgotam (sem dado do usuário). */
  mensagem: string;
  /** Resposta que conta como falha e dispara nova tentativa. Padrão: `!ok`. */
  ehFalha?: (resposta: Response) => boolean;
  /** Relógio em milissegundos (injetável em testes). */
  relogio?: () => number;
}

export function comResiliencia(buscar: typeof fetch, opcoes: OpcoesResiliencia): typeof fetch {
  const ehFalha = opcoes.ehFalha ?? ((resposta: Response) => !resposta.ok);
  const agora = opcoes.relogio ?? (() => Date.now());
  let falhas = 0;
  let abertoAte = 0;
  return async (url, init) => {
    if (agora() < abertoAte) throw new AccessIndisponivel("circuito aberto");
    for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
      try {
        const resposta = await buscar(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!ehFalha(resposta)) {
          falhas = 0;
          return resposta;
        }
      } catch {
        // falha de rede ou timeout: tenta de novo
      }
    }
    falhas++;
    if (falhas >= FALHAS_PARA_ABRIR) abertoAte = agora() + CIRCUITO_ABERTO_MS;
    throw new AccessIndisponivel(opcoes.mensagem);
  };
}
