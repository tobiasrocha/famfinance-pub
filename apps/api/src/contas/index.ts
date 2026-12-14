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

/** Valor poupado por mês: aportes menos resgates de reserva, sem as transferências canceladas. */
export function criarPoupadoPorMes(d1: D1Database) {
  return {
    async porMes(familiaId: string, de: string, ate: string): Promise<ReadonlyMap<string, number>> {
      const { results } = await d1
        .prepare(
          `SELECT substr(data, 1, 7) AS mes,
                  SUM(CASE tipo WHEN 'aporte_reserva' THEN valor_centavos
                                WHEN 'resgate_reserva' THEN -valor_centavos ELSE 0 END) AS total
           FROM transferencias
           WHERE familia_id = ? AND cancelada_em IS NULL AND data BETWEEN ? AND ?
           GROUP BY mes`,
        )
        .bind(familiaId, `${de}-01`, `${ate}-31`)
        .all<{ mes: string; total: number }>();
      return new Map(results.map((linha) => [linha.mes, linha.total]));
    },
  };
}

/** Contas não arquivadas com o saldo de agora (cartão negativo, ajustes incluídos). */
export function criarSaldosPorConta(d1: D1Database) {
  const contas = criarRepositorioContas(d1);
  const movimentos = criarMovimentos(d1);
  return {
    async ativas(familiaId: string) {
      const [lista, soma] = await Promise.all([
        contas.listar(familiaId, false),
        movimentos.somar(familiaId),
      ]);
      return lista.map((c) => ({
        id: c.id,
        nome: c.nome,
        tipo: c.tipo,
        saldoCentavos: comSaldo(c, soma.get(c.id)).saldoCentavos,
      }));
    },
  };
}
