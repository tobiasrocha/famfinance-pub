/** FFN-T06 — limite por categoria e mês, com o consumo das despesas pagas (FFN-B-026). */
import { hojeEmSaoPaulo } from "@famfinance/core";
import { useRef, useState } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { SeletorDeMes } from "../../componentes/SeletorDeMes";
import type { OpcaoCategoria } from "../lancamentos/tipos";
import { somarMeses } from "../lancamentos/tipos";

import { criarFilaDeEnvio } from "./fila-de-envio";
import { LinhaDeOrcamento, type Resultado } from "./LinhaDeOrcamento";
import { SecaoMetas } from "./SecaoMetas";

interface ItemDeOrcamento {
  categoriaId: string;
  limiteCentavos: number | null;
  consumoCentavos: number;
}

type Limites = Record<string, number | null>;

/** Uma fila por mês e categoria, fora da tela: um envio pendente sobrevive a sair e voltar. */
const filas = new Map<
  string,
  { rodar: (envio: () => Promise<Resultado>) => Promise<Resultado>; pendentes: number }
>();

async function enfileirar(chave: string, envio: () => Promise<Resultado>): Promise<Resultado> {
  let fila = filas.get(chave);
  if (!fila) {
    fila = { rodar: criarFilaDeEnvio((tarefa) => tarefa()), pendentes: 0 };
    filas.set(chave, fila);
  }
  fila.pendentes += 1;
  try {
    return await fila.rodar(envio);
  } finally {
    fila.pendentes -= 1;
  }
}

const temPendente = (chave: string) => (filas.get(chave)?.pendentes ?? 0) > 0;

export function PaginaOrcamento() {
  const online = useOnline();
  const [mes, setMes] = useState(() => hojeEmSaoPaulo().slice(0, 7));
  const [revisao, setRevisao] = useState(0);
  const [mensagem, setMensagem] = useState("");
  const [falhou, setFalhou] = useState(false);
  /** Limites salvos nesta tela, por mês, até a próxima leitura. */
  const [salvos, setSalvos] = useState<Record<string, Limites>>({});
  const lista = useRef<HTMLUListElement>(null);
  const orcamento = useConsulta<{ mes: string; itens: ItemDeOrcamento[] }>(
    `/api/v1/orcamentos?mes=${mes}`,
    revisao,
  );
  const categorias = useConsulta<OpcaoCategoria[]>("/api/v1/categorias", revisao);

  /** Esvazia antes: o mesmo texto de novo não seria anunciado pelo leitor de tela. */
  const anunciar = (texto: string) => {
    setMensagem("");
    setTimeout(() => setMensagem(texto), 50);
  };

  const recarregar = (texto: string) => {
    setMensagem(texto);
    setFalhou(false);
    setSalvos((antes) => ({ ...antes, [mes]: {} }));
    setRevisao((n) => n + 1);
  };

  const salvar = (categoriaId: string, limiteCentavos: number | null) =>
    enfileirar(`${mes}:${categoriaId}`, () => enviar(categoriaId, limiteCentavos));

  async function enviar(categoriaId: string, limiteCentavos: number | null): Promise<Resultado> {
    // PUT é idempotente: repetir com o mesmo corpo dá o mesmo resultado.
    const resposta = await fetch("/api/v1/orcamentos", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mes, limites: [{ categoriaId, limiteCentavos }] }),
    }).catch(() => undefined);
    if (resposta?.ok) {
      setSalvos((antes) => ({ ...antes, [mes]: { ...antes[mes], [categoriaId]: limiteCentavos } }));
      setFalhou(false);
      anunciar("Orçamento salvo.");
      return "ok";
    }
    setMensagem("");
    return resposta?.status === 422 ? "invalido" : "falhou";
  }

  async function copiar() {
    const resposta = await fetch("/api/v1/orcamentos/copia", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ de: somarMeses(mes, -1), para: mes }),
    }).catch(() => undefined);
    if (resposta?.ok) recarregar("Orçamento copiado do mês anterior.");
    else setFalhou(true);
  }

  const negado = [orcamento, categorias].some((c) => c.estado === "falha" && c.status === 403);
  const falha = [orcamento, categorias].some((c) => c.estado === "falha");
  const pronto = orcamento.estado === "ok" && categorias.estado === "ok";

  const despesas = categorias.estado === "ok" ? categorias.dados : [];
  const ativas = despesas.filter((c) => c.tipo === "despesa" && c.arquivadaEm === null);
  // As filhas ficam sob a mãe; cada uma tem o seu próprio limite.
  const ordenadas = ativas
    .filter((c) => !ativas.some((outra) => outra.id === c.paiId))
    .flatMap((mae) => [
      { categoria: mae, filha: false },
      ...ativas.filter((c) => c.paiId === mae.id).map((categoria) => ({ categoria, filha: true })),
    ]);
  const itens = new Map(
    (orcamento.estado === "ok" ? orcamento.dados.itens : []).map((i) => [i.categoriaId, i]),
  );
  const limiteDe = (id: string) => {
    const nesta = salvos[mes];
    return nesta && id in nesta ? (nesta[id] ?? null) : (itens.get(id)?.limiteCentavos ?? null);
  };
  const semLimites = pronto && ordenadas.every(({ categoria }) => limiteDe(categoria.id) === null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl">Orçamento</h1>
        {pronto && !semLimites && (
          <button type="button" className="botao" disabled={!online} onClick={() => void copiar()}>
            Copiar orçamento do mês anterior
          </button>
        )}
      </div>
      <SeletorDeMes mes={mes} aoMudar={setMes} />

      <div className="tablet:grid tablet:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] tablet:items-start tablet:gap-6">
        <div className="min-w-0">
          {!online && <Aviso>Sem internet. Mostrando os dados salvos.</Aviso>}
          <p role="status" className={mensagem ? "mt-3 text-success" : "sr-only"}>
            {mensagem}
          </p>
          {falhou && <Aviso alerta>Não conseguimos salvar. Tente de novo.</Aviso>}

          {negado && <Aviso alerta>Esta área é só para adultos.</Aviso>}
          {!negado && falha && (
            <Aviso alerta>
              <p>Não conseguimos carregar o orçamento.</p>
              <button type="button" className="botao mt-2" onClick={() => recarregar("")}>
                Tentar de novo
              </button>
            </Aviso>
          )}
          {!falha && !pronto && <Carregando />}

          {pronto && (
            <>
              {semLimites && (
                <Aviso>
                  <p>Defina quanto quer gastar em cada categoria.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="botao"
                      disabled={!online}
                      onClick={() => void copiar()}
                    >
                      Copiar orçamento do mês anterior
                    </button>
                    <button
                      type="button"
                      className="botao"
                      disabled={!online}
                      onClick={() => lista.current?.querySelector("input")?.focus()}
                    >
                      Definir do zero
                    </button>
                  </div>
                </Aviso>
              )}
              {ordenadas.length === 0 ? (
                <Aviso>Cadastre categorias de despesa em Configurações para definir limites.</Aviso>
              ) : (
                <ul ref={lista} className="mt-4 grid gap-3">
                  {ordenadas.map(({ categoria, filha }) => (
                    <LinhaDeOrcamento
                      // A cópia e o "Tentar de novo" recomeçam o campo, mesmo com rascunho.
                      key={`${mes}-${categoria.id}-${revisao}`}
                      nome={categoria.nome}
                      filha={filha}
                      limiteCentavos={limiteDe(categoria.id)}
                      consumoCentavos={itens.get(categoria.id)?.consumoCentavos ?? 0}
                      editavel={online}
                      envioPendente={temPendente(`${mes}:${categoria.id}`)}
                      aoSalvar={(limite) => salvar(categoria.id, limite)}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
        <SecaoMetas />
      </div>
    </>
  );
}
