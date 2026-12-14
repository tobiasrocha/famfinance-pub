/** FFN-RF-025 — categorias em dois níveis; a filha tem o tipo da mãe. */
export type TipoCategoria = "despesa" | "receita";

export interface Categoria {
  id: string;
  nome: string;
  tipo: TipoCategoria;
  paiId: string | null;
  arquivadaEm: string | null;
}

const semAcentos = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Repetido no mesmo nível: mesmo tipo e mesma mãe, sem diferenciar acentos. */
export const mesmoNome = (a: Categoria, b: Categoria): boolean =>
  a.tipo === b.tipo && a.paiId === b.paiId && semAcentos(a.nome) === semAcentos(b.nome);

/** Lista inicial aceita pelo administrador. */
const PADRAO: Record<TipoCategoria, Record<string, string[]>> = {
  despesa: {
    Moradia: [
      "Aluguel e financiamento",
      "Condomínio",
      "Energia",
      "Água",
      "Gás",
      "Internet e telefone",
    ],
    Alimentação: ["Mercado", "Padaria", "Restaurantes e delivery"],
    Transporte: ["Combustível", "Aplicativo e transporte público", "Manutenção e seguro"],
    Saúde: ["Plano de saúde", "Farmácia", "Consultas e exames"],
    Educação: ["Escola e faculdade", "Cursos e material"],
    Lazer: ["Passeios", "Viagens", "Assinaturas"],
    Vestuário: [],
    "Cuidados pessoais": [],
    "Impostos e taxas": [],
    "Outras despesas": [],
  },
  receita: {
    Salário: [],
    "Renda extra": [],
    Rendimentos: [],
    Reembolsos: [],
    "Outras receitas": [],
  },
};

export function categoriasPadrao(gerarId: () => string): Categoria[] {
  return (Object.keys(PADRAO) as TipoCategoria[]).flatMap((tipo) =>
    Object.entries(PADRAO[tipo]).flatMap(([nome, filhas]) => {
      const mae: Categoria = { id: gerarId(), nome, tipo, paiId: null, arquivadaEm: null };
      return [
        mae,
        ...filhas.map((filha) => ({ ...mae, id: gerarId(), nome: filha, paiId: mae.id })),
      ];
    }),
  );
}
