/** Acesso à API, com cópia do que já foi aberto para consultar sem internet. */
import { useEffect, useState, useSyncExternalStore } from "react";

import { apagar, esvaziar, gravar, ler, type Limpeza } from "./offline/armazenamento";
import {
  foraEntrou,
  marcarForaEntrou,
  removerMarcaForaEntrou,
} from "./offline/marca-fora-entrou";

export interface ResumoArtigo {
  slug: string;
  titulo: string;
  papeis: string[];
}

export interface Artigo extends ResumoArtigo {
  conteudo: string;
}

/** O status do próprio pedido de acesso de quem está sem cadastro. */
export interface SolicitacaoDoEu {
  status: "pendente" | "rejeitada" | "expirada";
  criadoEm: string;
  expiraEm: string;
}

export type Eu =
  | { semCadastro: true; solicitacao?: SolicitacaoDoEu }
  | { semCadastro?: never; usuarioId: string; papel: string; flags: string[] };

const salvos = new Map<string, unknown>();

/** A última resposta boa desta sessão, para quando a atualização falha. */
export const copiaSalva = <T>(url: string) => salvos.get(url) as T | undefined;

export const urlArtigo = (slug: string) => `/api/v1/ajuda/artigos/${slug}`;

export function artigosSalvos(): Artigo[] {
  return [...salvos]
    .filter(([url]) => url.startsWith(urlArtigo("")))
    .map(([, artigo]) => artigo as Artigo);
}

export type Consulta<T> =
  | { estado: "carregando" }
  | { estado: "ok"; dados: T; doCache: boolean }
  /** `status` 0: sem rede e sem cópia salva. `codigo` vem do problem+json da API. */
  | { estado: "falha"; status: number; codigo?: string };

const EU = "/api/v1/eu";
/** O administrador que entrou por código de e-mail é recusado (FFN-T10-CA-10). */
export const ENTRAR_COM_GOOGLE = "entrar_com_google";
/** O que também fica no aparelho. Nada de membros nem de e-mails. */
// Dos lançamentos, só os recentes e a lista de um período: buscas e filtros não ficam gravados.
const NO_APARELHO =
  /^\/api\/v1\/((eu|contas|categorias|painel|resumo-familiar)(\?|$)|lancamentos\?(tipo=despesa&estado=pago|de=[\d-]+&ate=[\d-]+)$)/;

async function guardar(url: string, dados: unknown) {
  let gravavel = true;
  if (url === EU) {
    const novo = dados as Eu;
    // Quem não é membro não guarda nada, nem o status do próprio pedido de acesso (FFN-T13).
    if (novo.semCadastro) {
      // Marca antes de limpar: se a limpeza falhar, o offline já não serve cópias (CA-25).
      marcarForaEntrou();
      await esvaziarCopias();
      return;
    }
    const antes = await ler<Eu>("copias", EU);
    const anterior = antes && !antes.semCadastro ? antes : undefined;
    const outraPessoa = !!anterior && anterior.usuarioId !== novo.usuarioId;
    // A cópia é de quem a abriu, e filho não vê finanças: só fica o que ele já abriu como filho.
    const virouFilho = novo.papel === "filho" && anterior?.papel !== "filho";
    if (virouFilho || outraPessoa || foraEntrou()) {
      marcarForaEntrou(); // só sai com "apagado": limpeza que falha é repetida na próxima abertura
      // Sem gravar o /eu novo, a próxima abertura repete a limpeza, mesmo que a marca não
      // tenha sido aceita (FFN-T09-CA-08).
      gravavel = (await esvaziarCopias()) === "apagado";
      // Com o /eu de adulto no aparelho, o app abriria como adulto sem internet.
      if (!gravavel && novo.papel === "filho") await apagar("copias", EU);
    }
  }
  salvos.set(url, dados);
  if (gravavel && NO_APARELHO.test(url)) await gravar("copias", url, dados);
}

/** A marca de pessoa de fora só sai com "apagado": a falha de abertura do banco pode ser transitória. */
export async function esvaziarCopias(): Promise<Limpeza> {
  salvos.clear();
  const limpeza = await esvaziar("copias");
  if (limpeza === "apagado") removerMarcaForaEntrou();
  return limpeza;
}

async function lerCodigo(resposta: Response): Promise<string | undefined> {
  try {
    const corpo = (await resposta.json()) as { codigo?: unknown };
    return typeof corpo.codigo === "string" ? corpo.codigo : undefined;
  } catch {
    return undefined;
  }
}

async function falhar(url: string, resposta: Response): Promise<Consulta<never>> {
  const codigo = await lerCodigo(resposta);
  if (url === EU && resposta.status === 403 && codigo === ENTRAR_COM_GOOGLE) {
    // Mesmo que o aparelho não deixe apagar, a recusa vale: nunca cair no ramo offline.
    await esvaziarCopias().catch(() => undefined);
  }
  return codigo === undefined
    ? { estado: "falha", status: resposta.status }
    : { estado: "falha", status: resposta.status, codigo };
}

export async function consultar<T>(url: string): Promise<Consulta<T>> {
  try {
    // Com a sessão vencida, o Access redireciona para o login em outro endereço.
    const resposta = await fetch(url, { redirect: "manual" });
    if (resposta.type === "opaqueredirect") return { estado: "falha", status: 401 };
    if (!resposta.ok) return await falhar(url, resposta);
    const dados = (await resposta.json()) as T;
    await guardar(url, dados);
    return { estado: "ok", dados, doCache: false };
  } catch {
    if (foraEntrou()) return { estado: "falha", status: 0 };
    const dados = (salvos.get(url) as T | undefined) ?? (await ler<T>("copias", url));
    if (dados === undefined) return { estado: "falha", status: 0 };
    salvos.set(url, dados);
    return { estado: "ok", dados, doCache: true };
  }
}

/** Mudar `revisao` busca de novo, mantendo na tela o que já havia. */
export function useConsulta<T>(url: string, revisao = 0): Consulta<T> {
  const [resultado, setResultado] = useState<{ url: string; consulta: Consulta<T> }>();

  useEffect(() => {
    let atual = true;
    void consultar<T>(url).then((consulta) => {
      if (atual) setResultado({ url, consulta });
    });
    return () => {
      atual = false;
    };
  }, [url, revisao]);

  return resultado?.url === url ? resultado.consulta : { estado: "carregando" };
}

function assinarRede(avisar: () => void) {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
}

export const useOnline = () => useSyncExternalStore(assinarRede, () => navigator.onLine);
