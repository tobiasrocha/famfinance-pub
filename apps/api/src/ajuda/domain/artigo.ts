/** FFN-22 — artigo da Central de Ajuda: front matter, quem pode ver e busca. */
import type { Papel } from "../../_plataforma/auth/identidade";

export interface Artigo {
  slug: string;
  titulo: string;
  /** Papéis que podem ver; `todos` libera para qualquer membro. */
  papeis: string[];
  telas: string[];
  atualizadoEm: string;
  conteudo: string;
}

export function lerArtigo(slug: string, markdown: string): Artigo {
  const [, cabecalho = "", conteudo = ""] =
    /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(markdown.replaceAll("\r\n", "\n")) ?? [];
  const campo = (nome: string) =>
    new RegExp(`^${nome}:(.*)$`, "m").exec(cabecalho)?.[1]?.trim() ?? "";
  const lista = (nome: string) =>
    campo(nome)
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  return {
    slug,
    titulo: campo("titulo"),
    papeis: lista("papeis"),
    telas: lista("telas"),
    atualizadoEm: campo("atualizado_em"),
    conteudo: conteudo.trim(),
  };
}

/** Sem `papeis` no front matter, ninguém vê. */
export function podeVer(artigo: Artigo, papel: Papel): boolean {
  return artigo.papeis.includes("todos") || artigo.papeis.includes(papel);
}

const semAcentos = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Todas as palavras da busca precisam aparecer no título ou no texto. */
export function combina(artigo: Artigo, busca: string): boolean {
  const alvo = semAcentos(`${artigo.titulo}\n${artigo.conteudo}`);
  return semAcentos(busca)
    .split(/\s+/)
    .every((palavra) => alvo.includes(palavra));
}
