/** API pública do módulo `administracao` (FFN-02). */
import { criarRepositorioCategorias } from "./adapters/repositorio-categorias";

export function criarConsultaCategorias(d1: D1Database) {
  const categorias = criarRepositorioCategorias(d1);
  return {
    /** Todas de uma vez, para quem confere muitas (limite de consultas do D1). */
    async porId(familiaId: string) {
      const lista = await categorias.listar(familiaId);
      return new Map(
        lista.map((c) => [c.id, { nome: c.nome, tipo: c.tipo, arquivada: c.arquivadaEm !== null }]),
      );
    },
    async buscar(familiaId: string, id: string) {
      const categoria = (await categorias.listar(familiaId)).find((c) => c.id === id);
      return (
        categoria && {
          nome: categoria.nome,
          tipo: categoria.tipo,
          arquivada: categoria.arquivadaEm !== null,
        }
      );
    },
  };
}
