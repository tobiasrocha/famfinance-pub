/** FFN-T10 — Membros, Categorias e Este aparelho; as outras seções chegam depois. */
import { useState } from "react";

import { useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";

import { EsteAparelho } from "./EsteAparelho";
import { FormularioMembro } from "./FormularioMembro";
import { SecaoCategorias } from "./SecaoCategorias";
import { ContadorPendentes, SecaoSolicitacoes } from "./SecaoSolicitacoes";
import { useSolicitacoes } from "./solicitacoes";
import { PAPEIS, type Membro } from "./tipos";

const SECOES = ["Membros", "Categorias", "Este aparelho"] as const;

export function PaginaConfiguracoes({ usuarioId }: { usuarioId: string }) {
  const [secao, setSecao] = useState<(typeof SECOES)[number]>("Membros");
  const solicitacoes = useSolicitacoes();
  /** Autorizar cria ou reativa um membro: a lista de membros precisa buscar de novo. */
  const [autorizacoes, setAutorizacoes] = useState(0);
  const pendentes = solicitacoes.estado === "ok" ? solicitacoes.pendentes.length : 0;
  return (
    <>
      <h1 className="text-3xl">Configurações</h1>
      <div role="group" aria-label="Seções" className="mt-3 flex flex-wrap gap-2">
        {SECOES.map((nome) => (
          <button
            key={nome}
            type="button"
            className={secao === nome ? "botao-primario" : "botao"}
            aria-pressed={secao === nome}
            onClick={() => setSecao(nome)}
          >
            {nome}
            {nome === "Membros" && pendentes > 0 && <ContadorPendentes n={pendentes} />}
          </button>
        ))}
      </div>
      {secao === "Membros" ? (
        <>
          <SecaoMembros usuarioId={usuarioId} atualizar={autorizacoes} />
          <SecaoSolicitacoes
            estado={solicitacoes.estado}
            pendentes={solicitacoes.pendentes}
            falhaAtualizar={solicitacoes.falhaAtualizar}
            recarregar={solicitacoes.recarregar}
            remover={solicitacoes.remover}
            aoDecidir={() => setAutorizacoes((n) => n + 1)}
          />
        </>
      ) : secao === "Categorias" ? (
        <SecaoCategorias />
      ) : (
        <EsteAparelho />
      )}
    </>
  );
}

function SecaoMembros({ usuarioId, atualizar }: { usuarioId: string; atualizar: number }) {
  const online = useOnline();
  const [revisao, setRevisao] = useState(0);
  /** `null`: fechado; `undefined`: membro novo. */
  const [editando, setEditando] = useState<Membro | null | undefined>(null);
  const [aviso, setAviso] = useState<{ texto: string; emailNovo?: string | undefined }>({
    texto: "",
  });
  const [falhou, setFalhou] = useState(false);
  const consulta = useConsulta<Membro[]>("/api/v1/membros", revisao + atualizar);

  const recarregar = (texto: string, emailNovo?: string) => {
    setAviso({ texto, emailNovo });
    setFalhou(false);
    setRevisao((n) => n + 1);
  };

  async function ativar(membro: Membro) {
    const ativo = !membro.ativo;
    if (!ativo && !window.confirm(`Desativar o acesso de ${membro.nome}?`)) return;
    const resposta = await fetch(`/api/v1/membros/${membro.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ativo }),
    }).catch(() => undefined);
    if (resposta?.ok) recarregar(ativo ? "Acesso reativado." : "Acesso desativado.");
    else setFalhou(true);
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl">Membros</h2>
        <button
          type="button"
          className="botao-primario"
          disabled={!online}
          onClick={() => setEditando(undefined)}
        >
          Cadastrar membro
        </button>
      </div>

      {!online && <Aviso>Sem internet. Não é possível salvar agora.</Aviso>}
      <div role="status" className={aviso.texto ? "mt-3" : "sr-only"}>
        <p className="text-success wrap-anywhere">{aviso.texto}</p>
        {aviso.emailNovo !== undefined && (
          <p className="mt-1">
            Inclua este e-mail também na política Allow do Cloudflare Access. Sem isso a pessoa não
            consegue entrar.
          </p>
        )}
      </div>
      {falhou && <Aviso alerta>Não conseguimos salvar. Tente de novo.</Aviso>}

      {consulta.estado === "carregando" && <Carregando />}
      {consulta.estado === "falha" && (
        <Aviso alerta>
          <p>Não conseguimos carregar os membros.</p>
          <button type="button" className="botao mt-2" onClick={() => recarregar("")}>
            Tentar de novo
          </button>
        </Aviso>
      )}

      {consulta.estado === "ok" && (
        <ul role="list" className="mt-3 space-y-3">
          {consulta.dados.map((membro) => (
            <li
              key={membro.id}
              className="rounded-md border border-border bg-surface p-3 desktop:flex desktop:items-center desktop:justify-between desktop:gap-4"
            >
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{membro.nome}</p>
                <p className="text-sm wrap-anywhere text-text-muted">{membro.email}</p>
                <p className="text-sm text-text-muted">
                  {PAPEIS[membro.papel]}
                  {!membro.ativo && " · desativado"}
                </p>
              </div>
              {membro.id === usuarioId ? (
                // FFN-T10-CA-15: ninguém altera o próprio acesso.
                <p className="mt-2 text-sm text-text-muted desktop:mt-0">Você</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2 desktop:mt-0">
                  <button
                    type="button"
                    className="botao"
                    disabled={!online}
                    aria-label={`Editar ${membro.nome}`}
                    onClick={() => setEditando(membro)}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="botao"
                    disabled={!online}
                    aria-label={`${membro.ativo ? "Desativar" : "Reativar"} ${membro.nome}`}
                    onClick={() => void ativar(membro)}
                  >
                    {membro.ativo ? "Desativar" : "Reativar"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {editando !== null && (
        <FormularioMembro
          membro={editando}
          aoFechar={() => setEditando(null)}
          aoSalvar={(emailNovo) => {
            const novo = editando === undefined;
            setEditando(null);
            recarregar(novo ? `${emailNovo} cadastrado.` : "Alteração salva.", emailNovo);
          }}
        />
      )}
    </>
  );
}
