/**
 * Adaptador do endpoint get-identity do Cloudflare Access (FFN-ADR-015).
 * Host fixo vindo da configuração (nunca de dado do usuário), timeout, uma nova
 * tentativa, circuit breaker e cache por identity_nonce. Não registra token nem e-mail.
 * O token vai no cookie CF_Authorization (forma real confirmada na T-004.9).
 */
import type { ConsultarMetodoLogin, MetodoLogin } from "./metodo-login";
import { registrarGetIdentityNaoOk } from "../observabilidade/logger";
import { comResiliencia } from "./resiliencia";

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX = 500;

export interface OpcoesConsultaMetodoLogin {
  fetch?: typeof fetch;
  /** Relógio em milissegundos (injetável em testes). */
  relogio?: () => number;
}

/** Nonce + e-mail: o resultado não vale para outro e-mail. Nunca inclui o token. */
function chaveDoCache(nonce: string, email: string): string {
  return `${nonce}|${email.toLowerCase()}`;
}

function mapearTipo(tipo: unknown): MetodoLogin {
  if (tipo === "google") return "google";
  if (tipo === "onetimepin") return "codigo_email";
  return "outro";
}

function mapearResposta(corpo: unknown, email: string): MetodoLogin {
  if (typeof corpo !== "object" || corpo === null) return "outro";
  const { email: emailResposta, idp } = corpo as { email?: unknown; idp?: unknown };
  if (typeof emailResposta !== "string" || emailResposta.toLowerCase() !== email.toLowerCase()) {
    return "outro";
  }
  if (typeof idp !== "object" || idp === null) return "outro";
  return mapearTipo((idp as { type?: unknown }).type);
}

export function criarConsultaMetodoLogin(
  opcoes: OpcoesConsultaMetodoLogin = {},
): ConsultarMetodoLogin {
  // `fetch` do Workers não pode ser chamado solto de outro objeto.
  const buscar = opcoes.fetch ?? ((url, init) => fetch(url, init));
  const agora = opcoes.relogio ?? (() => Date.now());
  const cache = new Map<string, { metodo: MetodoLogin; expiraEm: number }>();
  const buscarSeguro = comResiliencia(buscar, {
    mensagem: "get-identity indisponível",
    // 5xx, 429 e 408 são indisponibilidade; os demais 4xx (401/403...) são identidade não reconhecida.
    ehFalha: (resposta) => resposta.status >= 500 || resposta.status === 429 || resposta.status === 408,
    relogio: agora,
  });

  function guardar(nonce: string, metodo: MetodoLogin): void {
    const t = agora();
    if (cache.size >= CACHE_MAX) {
      for (const [chave, v] of cache) if (v.expiraEm <= t) cache.delete(chave);
      if (cache.size >= CACHE_MAX) cache.clear();
    }
    cache.set(nonce, { metodo, expiraEm: t + CACHE_TTL_MS });
  }

  return async (token, { dominioDoTime }, email, nonce) => {
    if (nonce !== undefined && nonce !== "") {
      const item = cache.get(chaveDoCache(nonce, email));
      if (item !== undefined && item.expiraEm > agora()) return item.metodo;
    }
    const host = dominioDoTime.replace(/^https:\/\//, "").replace(/\/+$/, "");
    const resposta = await buscarSeguro(`https://${host}/cdn-cgi/access/get-identity`, {
      // O get-identity lê o token do cookie CF_Authorization, não de cabeçalho próprio.
      headers: { cookie: `CF_Authorization=${token}` },
    });
    // Só resposta 2xx com corpo válido é guardada; o resto é refeito na próxima chamada.
    if (!resposta.ok) {
      registrarGetIdentityNaoOk(resposta.status);
      return "outro";
    }
    let metodo: MetodoLogin;
    try {
      metodo = mapearResposta(await resposta.json(), email);
    } catch {
      // 2xx com corpo que não é JSON (ex.: página de login): registra só o status.
      registrarGetIdentityNaoOk(resposta.status);
      return "outro";
    }
    if (nonce !== undefined && nonce !== "") guardar(chaveDoCache(nonce, email), metodo);
    return metodo;
  };
}
