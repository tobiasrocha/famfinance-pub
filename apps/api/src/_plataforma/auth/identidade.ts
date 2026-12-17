/**
 * FFN-ADR-005 — de e-mail autenticado a usuário e papel. TypeScript puro: o acesso
 * a dados entra pela porta `RepositorioIdentidade`.
 */
import { FalhaDeRegra } from "@famfinance/core";

import type { MetodoLogin } from "./metodo-login";

export type Papel = "administrador" | "adulto" | "filho";

export interface Membro {
  usuarioId: string;
  familiaId: string;
  papel: Papel;
}

export type Identidade = ({ tipo: "membro" } & Membro) | { tipo: "sem_cadastro"; email: string };

export interface RepositorioIdentidade {
  /** Único acesso sem `familia_id`: é ele que descobre a família (e-mail é único). */
  buscarMembroAtivo(email: string): Promise<Membro | undefined>;
  /** Há algum usuário (ativo ou não)? Decide se o bootstrap ainda pode criar o administrador. */
  existeUsuario(): Promise<boolean>;
  /** Cria família e administrador somente se `usuarios` estiver vazia (atômico). */
  criarPrimeiroAdministrador(email: string): Promise<void>;
}

type Quem = { familiaId: string; usuarioId: string };

/** Devolve a identidade de qualquer membro, inclusive filho; não membro é recusado. */
export function exigirMembro(identidade: Identidade): Quem {
  if (identidade.tipo !== "membro") throw new FalhaDeRegra("sem_permissao");
  return identidade;
}

/** Devolve a identidade de administrador ou adulto; filho e não membro são recusados. */
export function exigirAdulto(identidade: Identidade): Quem {
  if (identidade.tipo !== "membro" || identidade.papel === "filho") {
    throw new FalhaDeRegra("sem_permissao");
  }
  return identidade;
}

/** Obtém o método de login da sessão atual; pode lançar se a consulta estiver indisponível. */
export type ObterMetodoLogin = () => Promise<MetodoLogin>;

/** Desfecho da conferência do método do administrador; sem e-mail, nonce ou token. */
export interface EventoMetodoLogin {
  metodo: MetodoLogin;
  modo: "observar" | "exigir";
  resultado: "aceito" | "observado" | "recusado";
}

/** `membro` é indefinido no bootstrap (ainda não há família). */
export type ObservadorMetodoLogin = (
  evento: EventoMetodoLogin,
  membro?: Membro,
) => void | Promise<void>;

export interface RegraMetodoLogin {
  /** Qualquer valor diferente de "observar" vale "exigir" (falha fechada). */
  modo: string | undefined;
  metodo: ObterMetodoLogin;
  observador?: ObservadorMetodoLogin;
}

/**
 * FFN-ADR-015: o administrador só entra por Google. Adulto e filho não consultam o método.
 * Em `exigir`, método diferente de Google recusa e falha da consulta propaga (nunca libera);
 * em `observar`, aceita e prossegue, inclusive se a consulta falhar.
 */
export async function exigirGoogleDoAdministrador(
  papel: Papel,
  metodo: ObterMetodoLogin,
  modo: string | undefined,
  observador?: (evento: EventoMetodoLogin) => void | Promise<void>,
): Promise<void> {
  if (papel !== "administrador") return;
  if (modo === "observar") {
    const obtido = await metodo().catch((): MetodoLogin => "outro");
    await observador?.({
      metodo: obtido,
      modo: "observar",
      resultado: obtido === "google" ? "aceito" : "observado",
    });
    return;
  }
  const obtido = await metodo();
  const aceito = obtido === "google";
  await observador?.({ metodo: obtido, modo: "exigir", resultado: aceito ? "aceito" : "recusado" });
  if (!aceito) throw new FalhaDeRegra("entrar_com_google");
}

/** Devolve a identidade do administrador; qualquer outra pessoa é recusada. */
export function exigirAdministrador(identidade: Identidade): Quem {
  if (identidade.tipo !== "membro" || identidade.papel !== "administrador") {
    throw new FalhaDeRegra("sem_permissao");
  }
  return identidade;
}
