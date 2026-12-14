/** FFN-RF-025 / FFN-T10-CA-07 — árvore de categorias editável. */
import { gerarUlid } from "@famfinance/core";
import { useState, type FormEvent } from "react";

import { useConsulta, useOnline } from "../../api";
import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { Aviso, Carregando } from "../../componentes/Estados";
import type { OpcaoCategoria } from "../lancamentos/tipos";

type Edicao = { categoria?: OpcaoCategoria; mae?: OpcaoCategoria };

const TIPOS = { despesa: "Despesas", receita: "Receitas" } as const;

const JSON_ = { "content-type": "application/json" };

function Formulario({
  categoria,
  mae,
  aoFechar,
  aoSalvar,
}: Edicao & { aoFechar: () => void; aoSalvar: () => void }) {
  const [chave] = useState(() => gerarUlid());
  const [nome, setNome] = useState(categoria?.nome ?? "");
  const [tipo, setTipo] = useState<OpcaoCategoria["tipo"]>("despesa");
  const [erro, setErro] = useState<{ nome?: string; envio?: string }>({});
  const [enviando, setEnviando] = useState(false);
  let titulo = "Nova categoria";
  if (mae) titulo = `Nova subcategoria de ${mae.nome}`;
  if (categoria) titulo = "Renomear categoria";

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!nome.trim()) return setErro({ nome: "Informe o nome." });
    setEnviando(true);
    const resposta = await fetch(`/api/v1/categorias${categoria ? `/${categoria.id}` : ""}`, {
      method: categoria ? "PATCH" : "POST",
      headers: categoria ? JSON_ : { ...JSON_, "idempotency-key": chave },
      body: JSON.stringify(
        categoria
          ? { nome: nome.trim() }
          : { nome: nome.trim(), tipo: mae?.tipo ?? tipo, ...(mae && { paiId: mae.id }) },
      ),
    }).catch(() => undefined);
    setEnviando(false);
    if (resposta?.ok) aoSalvar();
    else if (resposta?.status === 409) setErro({ nome: "Já existe uma categoria com esse nome." });
    else setErro({ envio: "Não conseguimos salvar. Tente de novo." });
  }

  return (
    <Dialogo titulo={titulo} aoFechar={aoFechar}>
      <form noValidate onSubmit={(evento) => void enviar(evento)}>
        {!categoria && !mae && (
          <fieldset className="mt-3 flex gap-4">
            <legend className="font-medium">Tipo</legend>
            {(["despesa", "receita"] as const).map((opcao) => (
              <label key={opcao} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="tipo"
                  className="size-5"
                  checked={tipo === opcao}
                  onChange={() => setTipo(opcao)}
                />
                {opcao === "despesa" ? "Despesa" : "Receita"}
              </label>
            ))}
          </fieldset>
        )}
        <Campo rotulo="Nome" erro={erro.nome}>
          {(ligacao) => (
            <input
              {...ligacao}
              className={CLASSE_CONTROLE}
              maxLength={60}
              autoComplete="off"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          )}
        </Campo>
        {erro.envio !== undefined && <Aviso alerta>{erro.envio}</Aviso>}
        <button type="submit" className="botao-primario mt-4 w-full" disabled={enviando}>
          Salvar
        </button>
      </form>
    </Dialogo>
  );
}

export function SecaoCategorias() {
  const online = useOnline();
  const [revisao, setRevisao] = useState(0);
  const [edicao, setEdicao] = useState<Edicao>();
  const [aviso, setAviso] = useState("");
  const [falha, setFalha] = useState("");
  const consulta = useConsulta<OpcaoCategoria[]>("/api/v1/categorias", revisao);

  const recarregar = (texto: string) => {
    setAviso(texto);
    setFalha("");
    setRevisao((n) => n + 1);
  };

  async function arquivar(categoria: OpcaoCategoria, temFilhas: boolean) {
    const arquivada = categoria.arquivadaEm === null;
    const junto = temFilhas ? " e as subcategorias dela" : "";
    if (arquivada && !window.confirm(`Arquivar ${categoria.nome}${junto}?`)) return;
    const resposta = await fetch(`/api/v1/categorias/${categoria.id}`, {
      method: "PATCH",
      headers: JSON_,
      body: JSON.stringify({ arquivada }),
    }).catch(() => undefined);
    if (resposta?.ok) recarregar(arquivada ? "Categoria arquivada." : "Categoria reativada.");
    else if (resposta?.status === 422) setFalha("Reative primeiro a categoria de cima.");
    else setFalha("Não conseguimos salvar. Tente de novo.");
  }

  const linha = (categoria: OpcaoCategoria, temFilhas: boolean, filha: boolean) => {
    const acao = categoria.arquivadaEm === null ? "Arquivar" : "Reativar";
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`min-w-0 wrap-anywhere ${filha ? "" : "font-medium"}`}>
          {categoria.nome}
          {categoria.arquivadaEm !== null && (
            <span className="text-sm text-text-muted"> · arquivada</span>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {!filha && categoria.arquivadaEm === null && (
            <button
              type="button"
              className="botao"
              disabled={!online}
              aria-label={`Nova subcategoria de ${categoria.nome}`}
              onClick={() => setEdicao({ mae: categoria })}
            >
              Nova subcategoria
            </button>
          )}
          <button
            type="button"
            className="botao"
            disabled={!online}
            aria-label={`Renomear ${categoria.nome}`}
            onClick={() => setEdicao({ categoria })}
          >
            Renomear
          </button>
          <button
            type="button"
            className="botao"
            disabled={!online}
            aria-label={`${acao} ${categoria.nome}`}
            onClick={() => void arquivar(categoria, temFilhas)}
          >
            {acao}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl">Categorias</h2>
        <button
          type="button"
          className="botao-primario"
          disabled={!online}
          onClick={() => setEdicao({})}
        >
          Nova categoria
        </button>
      </div>

      {!online && <Aviso>Sem internet. Não é possível salvar agora.</Aviso>}
      <p role="status" className={aviso ? "mt-3 text-success" : "sr-only"}>
        {aviso}
      </p>
      {falha && <Aviso alerta>{falha}</Aviso>}

      {consulta.estado === "carregando" && <Carregando />}
      {consulta.estado === "falha" && (
        <Aviso alerta>
          <p>Não conseguimos carregar as categorias.</p>
          <button type="button" className="botao mt-2" onClick={() => recarregar("")}>
            Tentar de novo
          </button>
        </Aviso>
      )}
      {consulta.estado === "ok" && consulta.dados.length === 0 && (
        <Aviso>Nada por aqui ainda.</Aviso>
      )}

      {consulta.estado === "ok" &&
        (["despesa", "receita"] as const).map((tipo) => (
          <section key={tipo} className="mt-4">
            <h3 className="text-lg">{TIPOS[tipo]}</h3>
            <ul role="list" className="mt-2 space-y-3">
              {consulta.dados
                .filter((c) => c.tipo === tipo && c.paiId === null)
                .map((mae) => {
                  const filhas = consulta.dados.filter((c) => c.paiId === mae.id);
                  return (
                    <li key={mae.id} className="rounded-md border border-border bg-surface p-3">
                      {linha(mae, filhas.length > 0, false)}
                      {filhas.length > 0 && (
                        <ul role="list" className="mt-2 space-y-2 border-l border-border pl-3">
                          {filhas.map((filha) => (
                            <li key={filha.id}>{linha(filha, false, true)}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}

      {edicao && (
        <Formulario
          {...edicao}
          aoFechar={() => setEdicao(undefined)}
          aoSalvar={() => {
            setEdicao(undefined);
            recarregar("Categoria salva.");
          }}
        />
      )}
    </>
  );
}
