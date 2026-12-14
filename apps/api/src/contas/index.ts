/** API pública do módulo `contas` (FFN-02). */
import { criarMovimentos } from "./adapters/movimentos-d1";
import { criarRepositorioContas } from "./adapters/repositorio-contas-d1";
import { comSaldo } from "./domain/conta";

/** Saldo atual das contas não arquivadas, com o cartão negativo (D-06). */
export function criarSaldoDasContas(d1: D1Database) {
  const contas = criarRepositorioContas(d1);
  const movimentos = criarMovimentos(d1);
  return {
    async somarAtivas(familiaId: string) {
      const [lista, soma] = await Promise.all([
        contas.listar(familiaId, false),
        movimentos.somar(familiaId),
      ]);
      return lista.reduce(
        (total, conta) => total + comSaldo(conta, soma.get(conta.id)).saldoCentavos,
        0,
      );
    },
  };
}

export function criarConsultaContas(d1: D1Database) {
  const contas = criarRepositorioContas(d1);
  return {
    async buscar(familiaId: string, id: string) {
      const conta = await contas.buscar(familiaId, id);
      return conta && { arquivada: conta.arquivadaEm !== null };
    },
    /** Todas de uma vez, para quem confere muitas (limite de consultas do D1). */
    async porId(familiaId: string) {
      const lista = await contas.listar(familiaId, true);
      return new Map(lista.map((c) => [c.id, { arquivada: c.arquivadaEm !== null }]));
    },
  };
}

/** Contas da família com o saldo já ajustado; quem consulta decide o que é reserva (FFN-RF-017). */
export function criarConsultaReservas(d1: D1Database) {
  const contas = criarRepositorioContas(d1);
  const movimentos = criarMovimentos(d1);
  return {
    async daFamilia(familiaId: string) {
      const [lista, soma] = await Promise.all([
        contas.listar(familiaId, true),
        movimentos.somar(familiaId),
      ]);
      return new Map(
        lista.map((c) => [
          c.id,
          {
            nome: c.nome,
            tipo: c.tipo,
            arquivada: c.arquivadaEm !== null,
            saldoCentavos: comSaldo(c, soma.get(c.id)).saldoCentavos,
          },
        ]),
      );
    },
  };
}
