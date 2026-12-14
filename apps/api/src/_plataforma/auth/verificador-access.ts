/**
 * Adaptador do Cloudflare Access: valida o JWT contra o JWKS do time. A chamada
 * externa tem timeout, uma nova tentativa e circuit breaker.
 */
import { createRemoteJWKSet, customFetch, jwtVerify } from "jose";

import { AccessIndisponivel, comResiliencia, TIMEOUT_TOTAL_MS } from "./resiliencia";

export { AccessIndisponivel };

export interface ConfiguracaoAccess {
  dominioDoTime: string;
  audiencia: string;
}

/** Identidade extraída de um JWT válido do Access. */
export interface TokenAceito {
  /** E-mail normalizado (sem espaços nas pontas, em minúsculas). */
  email: string;
  /** Claim `identity_nonce`, quando presente e textual. */
  identityNonce?: string;
}

/** Devolve a identidade do JWT válido, ou `undefined` se o token não for aceito. */
export type VerificarToken = (
  token: string,
  configuracao: ConfiguracaoAccess,
) => Promise<TokenAceito | undefined>;

export function criarVerificadorAccess(buscar?: typeof fetch): VerificarToken {
  // `fetch` do Workers não pode ser chamado solto de outro objeto.
  const buscarSeguro = comResiliencia(buscar ?? ((url, init) => fetch(url, init)), {
    mensagem: "JWKS indisponível",
  });
  const chavesPorEmissor = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

  return async (token, { dominioDoTime, audiencia }) => {
    const emissor = `https://${dominioDoTime.replace(/^https:\/\//, "").replace(/\/+$/, "")}`;
    let chaves = chavesPorEmissor.get(emissor);
    if (chaves === undefined) {
      chaves = createRemoteJWKSet(new URL(`${emissor}/cdn-cgi/access/certs`), {
        timeoutDuration: TIMEOUT_TOTAL_MS + 1_000,
        [customFetch]: buscarSeguro,
      });
      chavesPorEmissor.set(emissor, chaves);
    }
    try {
      const { payload } = await jwtVerify(token, chaves, {
        issuer: emissor,
        audience: audiencia,
        algorithms: ["RS256"],
        requiredClaims: ["exp"],
      });
      const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
      if (email === "") return undefined;
      const nonce = payload.identity_nonce;
      return typeof nonce === "string" ? { email, identityNonce: nonce } : { email };
    } catch (erro) {
      if (erro instanceof AccessIndisponivel) throw erro;
      return undefined;
    }
  };
}
