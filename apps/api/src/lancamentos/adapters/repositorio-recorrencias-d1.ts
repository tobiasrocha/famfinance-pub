/** Adaptador D1; filtra por `familia_id` (FFN-ADR-007), menos ao descobrir as famílias. */
import type { Previsto, RepositorioRecorrencias } from "../application/portas";
import { paraBusca, type Lancamento } from "../domain/lancamento";
import type { Recorrencia } from "../domain/recorrencia";

import { SELECT_LANCAMENTO } from "./repositorio-parcelamentos-d1";

const SELECT = `SELECT id, descricao, valor_centavos AS valorCentavos, conta_id AS contaId,
  categoria_id AS categoriaId, dia_do_mes AS diaDoMes, inicio, fim, ativa,
  criado_por AS criadoPor FROM recorrencias`;

type Linha = Omit<Recorrencia, "ativa"> & { ativa: number };

const daLinha = (linha: Linha): Recorrencia => ({ ...linha, ativa: linha.ativa === 1 });

export function criarRepositorioRecorrencias(d1: D1Database): RepositorioRecorrencias {
  // Um comando só para todas: o plano gratuito limita as consultas por pedido. O índice
  // único (recorrência, competência) faz a repetição não criar nada.
  const inserir = (familiaId: string, previstos: Previsto[], agora: string) =>
    d1
      .prepare(
        `INSERT INTO lancamentos (id, familia_id, tipo, estado, conta_id, categoria_id,
           descricao, descricao_busca, valor_centavos, vencimento, recorrencia_id,
           competencia, criado_por, criado_em, atualizado_em)
         SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.tipo'), 'previsto',
           json_extract(value, '$.contaId'), json_extract(value, '$.categoriaId'),
           json_extract(value, '$.descricao'), json_extract(value, '$.descricaoBusca'),
           json_extract(value, '$.valorCentavos'), json_extract(value, '$.vencimento'),
           json_extract(value, '$.recorrenciaId'), json_extract(value, '$.competencia'),
           json_extract(value, '$.autorId'), ?2, ?2
         FROM json_each(?3) WHERE 1
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        familiaId,
        agora,
        JSON.stringify(previstos.map((p) => ({ ...p, descricaoBusca: paraBusca(p.descricao) }))),
      );

  return {
    async buscar(familiaId, id) {
      const linha = await d1
        .prepare(`${SELECT} WHERE familia_id = ? AND id = ?`)
        .bind(familiaId, id)
        .first<Linha>();
      return linha ? daLinha(linha) : undefined;
    },

    async listar(familiaId) {
      const { results } = await d1
        .prepare(`${SELECT} WHERE familia_id = ? ORDER BY descricao, id`)
        .bind(familiaId)
        .all<Linha>();
      return results.map(daLinha);
    },

    async previstos(familiaId, recorrenciaId) {
      const { results } = await d1
        .prepare(
          `${SELECT_LANCAMENTO} WHERE familia_id = ? AND recorrencia_id = ? ORDER BY vencimento`,
        )
        .bind(familiaId, recorrenciaId)
        .all<Lancamento>();
      return results;
    },

    async criar(familiaId, r, previstos, agora) {
      try {
        await d1.batch([
          d1
            .prepare("INSERT INTO recorrencias VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)")
            .bind(
              r.id,
              familiaId,
              r.descricao,
              r.valorCentavos,
              r.contaId,
              r.categoriaId,
              r.diaDoMes,
              r.inicio,
              r.fim,
              r.criadoPor,
            ),
          inserir(familiaId, previstos, agora),
        ]);
        return true;
      } catch (erro) {
        if (String(erro).includes("UNIQUE constraint failed")) return false;
        throw erro;
      }
    },

    async gerar(familiaId, previstos, agora) {
      const resultado = await inserir(familiaId, previstos, agora).run();
      return resultado.meta.changes;
    },

    async alterar(familiaId, recorrencia, cancelarDepoisDe, agora) {
      const comandos = [
        d1
          .prepare("UPDATE recorrencias SET fim = ?, ativa = ? WHERE familia_id = ? AND id = ?")
          .bind(recorrencia.fim, recorrencia.ativa ? 1 : 0, familiaId, recorrencia.id),
      ];
      if (cancelarDepoisDe !== null) {
        comandos.push(
          d1
            .prepare(
              `UPDATE lancamentos SET estado = 'cancelado', atualizado_em = ?
               WHERE familia_id = ? AND recorrencia_id = ? AND estado = 'previsto'
                 AND vencimento > ?`,
            )
            .bind(agora, familiaId, recorrencia.id, cancelarDepoisDe),
        );
      }
      await d1.batch(comandos);
    },

    async familiasComAtivas() {
      const { results } = await d1
        .prepare("SELECT DISTINCT familia_id AS familiaId FROM recorrencias WHERE ativa = 1")
        .all<{ familiaId: string }>();
      return results.map((linha) => linha.familiaId);
    },
  };
}
