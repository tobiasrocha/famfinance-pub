/** FFN-T07 — contas por grupo, com saldo e transferências. Atualizar saldo das reservas. */
import { formatarReais } from "@famfinance/core";
import { useState } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { useAtalho } from "../../navegacao";

import { FormularioAjusteSaldo } from "./FormularioAjusteSaldo";
import { FormularioConta } from "./FormularioConta";
import { FormularioTransferencia } from "./FormularioTransferencia";
import { BANCOS, GRUPOS, TIPOS, type Conta } from "./tipos";

function Saldo({ conta }: { conta: Conta }) {
  const negativo = conta.saldoCentavos < 0;
  return (
    <span className="font-semibold">
      {formatarReais(conta.saldoCentavos)}
      {negativo && (
        <span className="font-normal text-text-muted">
          {" "}
          ({conta.tipo === "cartao" ? "devendo" : "negativo"})
        </span>
      )}
    </span>
  );
}

export function PaginaContas() {
  const online = useOnline();
  const [revisao, setRevisao] = useState(0);
  const [arquivadas, setArquivadas] = useState(false);
  /** `null`: fechado; `undefined`: conta nova. */
  const [editando, setEditando] = useState<Conta | null | undefined>(null);
  const [mensagem, setMensagem] = useState("");
  const [falhou, setFalhou] = useState(false);
  const [transferindo, setTransferindo] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  /** A transferência recém-feita, enquanto o "Desfazer" está à vista. */
  const [transferida, setTransferida] = useState<string>();
  const consulta = useConsulta<{ contas: Conta[]; valorPoupadoMesCentavos: number }>(
    arquivadas ? "/api/v1/contas?arquivadas=true" : "/api/v1/contas",
    revisao,
  );

  const recarregar = (texto: string) => {
    setMensagem(texto);
    setTransferida(undefined);
    setFalhou(false);
    setRevisao((n) => n + 1);
  };

  async function arquivar(conta: Conta) {
    const arquivada = conta.arquivadaEm === null;
    const resposta = await fetch(`/api/v1/contas/${conta.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ arquivada }),
    }).catch(() => undefined);
    if (resposta?.ok) recarregar(arquivada ? "Conta arquivada." : "Conta reativada.");
    else setFalhou(true);
  }

  async function desfazerTransferencia(id: string) {
    const resposta = await fetch(`/api/v1/transferencias/${id}`, { method: "DELETE" }).catch(
      () => undefined,
    );
    if (resposta?.ok) recarregar("Transferência desfeita.");
    else setFalhou(true);
  }

  const contas = consulta.estado === "ok" ? consulta.dados.contas : [];
  const ativas = contas.filter((conta) => conta.arquivadaEm === null);
  const total = ativas.reduce((soma, conta) => soma + conta.saldoCentavos, 0);
  const podeTransferir = online && ativas.length > 1;
  useAtalho("t", () => {
    if (podeTransferir && editando === null) setTransferindo(true);
  });
  const reservas = ativas.filter((c) =>
    ["investimento", "cofrinho", "cofre_fisico"].includes(c.tipo),
  );
  const podeAjustar = online && reservas.length > 0;
  useAtalho("a", () => {
    if (podeAjustar && editando === null) setAjustando(true);
  });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl">Contas</h1>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="botao"
            disabled={!podeTransferir}
            onClick={() => setTransferindo(true)}
          >
            Transferir
          </button>
          <button
            type="button"
            className="botao"
            disabled={!podeAjustar}
            onClick={() => setAjustando(true)}
          >
            Atualizar saldo
          </button>
          <button
            type="button"
            className="botao-primario"
            disabled={!online}
            onClick={() => setEditando(undefined)}
          >
            Nova conta
          </button>
        </div>
      </div>

      {!online && <Aviso>Sem internet. Mostrando os saldos salvos.</Aviso>}
      <div className={mensagem ? "mt-3 flex flex-wrap items-center gap-3" : "sr-only"}>
        <p role="status" className="text-success">
          {mensagem}
        </p>
        {transferida !== undefined && (
          <button
            type="button"
            className="botao"
            disabled={!online}
            onClick={() => void desfazerTransferencia(transferida)}
          >
            Desfazer
          </button>
        )}
      </div>
      {falhou && <Aviso alerta>Não conseguimos salvar. Tente de novo.</Aviso>}

      {consulta.estado === "carregando" && <Carregando />}
      {consulta.estado === "falha" && (
        <Aviso alerta>
          <p>Não conseguimos carregar as contas.</p>
          <button type="button" className="botao mt-2" onClick={() => recarregar("")}>
            Tentar de novo
          </button>
        </Aviso>
      )}

      {consulta.estado === "ok" && (
        <>
          {contas.length === 0 ? (
            <Aviso>Cadastre sua primeira conta.</Aviso>
          ) : (
            <>
              <p className="mt-3 text-lg">
                Total das contas: <strong>{formatarReais(total)}</strong>
              </p>
              <p>
                Valor poupado no mês:{" "}
                <strong>{formatarReais(consulta.dados.valorPoupadoMesCentavos)}</strong>
              </p>
            </>
          )}
          {GRUPOS.map((grupo) => {
            const doGrupo = contas.filter((conta) => grupo.tipos.includes(conta.tipo));
            if (doGrupo.length === 0) return null;
            return (
              <section key={grupo.titulo} className="mt-6">
                <h2 className="text-xl">{grupo.titulo}</h2>
                <ul className="mt-2 grid gap-3 tablet:grid-cols-2 desktop:grid-cols-1">
                  {doGrupo.map((conta) => (
                    <li
                      key={conta.id}
                      className="min-w-0 rounded-md border border-border bg-surface p-3 desktop:grid desktop:grid-cols-[1fr_14rem_auto] desktop:items-center desktop:gap-4"
                    >
                      <div className="min-w-0">
                        <p className="wrap-break-word font-medium">{conta.nome}</p>
                        <p className="text-sm text-text-muted">
                          {[
                            TIPOS[conta.tipo],
                            conta.banco && BANCOS[conta.banco],
                            conta.finalConta && `final ${conta.finalConta}`,
                            conta.arquivadaEm && "arquivada",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <p className="mt-1 desktop:mt-0 desktop:text-right">
                        <Saldo conta={conta} />
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2 desktop:mt-0">
                        <button
                          type="button"
                          className="botao"
                          disabled={!online}
                          aria-label={`Editar ${conta.nome}`}
                          onClick={() => setEditando(conta)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="botao"
                          disabled={!online}
                          aria-label={`${conta.arquivadaEm ? "Reativar" : "Arquivar"} ${conta.nome}`}
                          onClick={() => void arquivar(conta)}
                        >
                          {conta.arquivadaEm ? "Reativar" : "Arquivar"}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}

      <label className="mt-6 flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="size-5"
          checked={arquivadas}
          onChange={(e) => setArquivadas(e.target.checked)}
        />
        Mostrar arquivadas
      </label>
      <p className="mt-3 hidden text-sm text-text-muted desktop:block">
        Atalhos: T abre a transferência, A atualiza o saldo, ? abre a ajuda.
      </p>

      {transferindo && (
        <FormularioTransferencia
          contas={ativas}
          aoFechar={() => setTransferindo(false)}
          aoSalvar={({ id, valorCentavos }) => {
            setTransferindo(false);
            recarregar(`Transferência de ${formatarReais(valorCentavos)} registrada.`);
            setTransferida(id);
          }}
        />
      )}

      {ajustando && (
        <FormularioAjusteSaldo
          reservas={reservas}
          aoFechar={() => setAjustando(false)}
          aoSalvar={(rendimento) => {
            setAjustando(false);
            recarregar(
              rendimento >= 0
                ? `Saldo atualizado. Rendimento de ${formatarReais(rendimento)}.`
                : `Saldo atualizado. Queda de ${formatarReais(-rendimento)}.`,
            );
          }}
        />
      )}

      {editando !== null && (
        <FormularioConta
          conta={editando}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null);
            recarregar("Conta salva.");
          }}
        />
      )}
    </>
  );
}
