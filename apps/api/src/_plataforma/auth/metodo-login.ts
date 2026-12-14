/**
 * Porta: descobre por qual método o usuário entrou no Cloudflare Access (FFN-ADR-015).
 * O JWT traz o e-mail, mas não o provedor de login.
 */
import type { ConfiguracaoAccess } from "./verificador-access";

export type MetodoLogin = "google" | "codigo_email" | "outro";

/**
 * Devolve o método de login da sessão. `nonce` (identity_nonce do JWT) é opcional e
 * habilita o cache; nunca passe token ou e-mail como nonce.
 * Lança `AccessIndisponivel` quando o serviço do Access está indisponível.
 */
export type ConsultarMetodoLogin = (
  token: string,
  cfg: ConfiguracaoAccess,
  email: string,
  nonce?: string,
) => Promise<MetodoLogin>;
