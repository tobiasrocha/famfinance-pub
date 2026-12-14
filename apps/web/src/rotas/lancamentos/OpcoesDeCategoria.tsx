import type { OpcaoCategoria } from "./tipos";

/** Categoria principal seguida das suas subcategorias, num grupo quando houver. */
export function OpcoesDeCategoria({ categorias }: { categorias: OpcaoCategoria[] }) {
  return categorias
    .filter((categoria) => !categorias.some((outra) => outra.id === categoria.paiId))
    .map((mae) => {
      const filhas = categorias.filter((categoria) => categoria.paiId === mae.id);
      const opcoes = [mae, ...filhas].map((categoria) => (
        <option key={categoria.id} value={categoria.id}>
          {categoria.nome}
        </option>
      ));
      return filhas.length === 0 ? (
        opcoes
      ) : (
        <optgroup key={mae.id} label={mae.nome}>
          {opcoes}
        </optgroup>
      );
    });
}
