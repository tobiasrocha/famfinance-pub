/** FFN-RF-027 / FFN-T03 — busca e filtros: folha no celular, barra recolhível nos demais. */
import { lerCentavos } from "@famfinance/core";
import { useEffect, useState, type ReactNode, type RefObject } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";

import { diaMes } from "./acoes";
import { useTela } from "./ListaLancamentos";
import { OpcoesDeCategoria } from "./OpcoesDeCategoria";
import { periodoDoMes, type OpcaoCategoria, type OpcaoConta } from "./tipos";

export const SEM_FILTROS = {
  q: "",
  categoriaId: "",
  contaId: "",
  estado: "",
  valorMin: "",
  valorMax: "",
  de: "",
  ate: "",
};

export type Filtros = typeof SEM_FILTROS;

const ESTADOS = ["previsto", "pago", "conciliado", "cancelado"];

export function useAtrasado<T>(valor: T, atraso = 300): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const espera = setTimeout(() => setAtrasado(valor), atraso);
    return () => clearTimeout(espera);
  }, [valor, atraso]);
  return atrasado;
}

export function urlDaLista(mes: string, filtros: Filtros): string {
  const pedido = new URLSearchParams();
  for (const campo of ["q", "categoriaId", "contaId", "estado", "de", "ate"] as const) {
    const valor = filtros[campo].trim();
    if (valor) pedido.set(campo, valor);
  }
  for (const campo of ["valorMin", "valorMax"] as const) {
    const centavos = lerCentavos(filtros[campo]);
    if (centavos !== undefined && centavos >= 0) pedido.set(campo, String(centavos));
  }
  const periodo = filtros.de || filtros.ate ? "" : periodoDoMes(mes);
  return `/api/v1/lancamentos?${[periodo, pedido.toString()].filter(Boolean).join("&")}`;
}

export function descreverFiltros(
  filtros: Filtros,
  contas: OpcaoConta[],
  categorias: OpcaoCategoria[],
): string[] {
  const nome = (lista: { id: string; nome: string }[], id: string) =>
    lista.find((item) => item.id === id)?.nome ?? "";
  return [
    filtros.q.trim() && `Busca: ${filtros.q.trim()}`,
    filtros.categoriaId && `Categoria: ${nome(categorias, filtros.categoriaId)}`,
    filtros.contaId && `Conta: ${nome(contas, filtros.contaId)}`,
    filtros.estado && `Situação: ${filtros.estado}`,
    filtros.valorMin && `A partir de R$ ${filtros.valorMin}`,
    filtros.valorMax && `Até R$ ${filtros.valorMax}`,
    filtros.de && `Desde ${diaMes(filtros.de)}`,
    filtros.ate && `Até o dia ${diaMes(filtros.ate)}`,
  ].filter((texto) => texto !== "");
}

export function BarraDeBusca(props: {
  filtros: Filtros;
  aoMudar: (filtros: Filtros) => void;
  campo: RefObject<HTMLInputElement | null>;
  desligada: boolean;
  contas: OpcaoConta[];
  categorias: OpcaoCategoria[];
}) {
  const { filtros } = props;
  const [aberto, setAberto] = useState(false);
  const larga = useTela("tablet");
  const mudar = (campo: keyof Filtros, valor: string) =>
    props.aoMudar({ ...filtros, [campo]: valor });
  const ativos = Object.entries(filtros).filter(([campo, valor]) => campo !== "q" && valor).length;

  const selecao = (rotulo: string, campo: keyof Filtros, opcoes: ReactNode) => (
    <Campo rotulo={rotulo}>
      {(ligacao) => (
        <select
          {...ligacao}
          className={CLASSE_CONTROLE}
          value={filtros[campo]}
          onChange={(e) => mudar(campo, e.target.value)}
        >
          <option value="">Qualquer</option>
          {opcoes}
        </select>
      )}
    </Campo>
  );
  const entrada = (rotulo: string, campo: keyof Filtros, tipo: "text" | "date") => (
    <Campo
      rotulo={rotulo}
      erro={
        tipo === "text" && filtros[campo] !== "" && !((lerCentavos(filtros[campo]) ?? -1) >= 0)
          ? "Valor inválido: filtro não aplicado. Ex.: 1.234,56"
          : undefined
      }
    >
      {(ligacao) => (
        <input
          {...ligacao}
          type={tipo}
          inputMode={tipo === "text" ? "decimal" : undefined}
          autoComplete="off"
          className={CLASSE_CONTROLE}
          value={filtros[campo]}
          onChange={(e) => mudar(campo, e.target.value)}
        />
      )}
    </Campo>
  );

  const campos = (
    <fieldset className="mt-3">
      <legend className="sr-only">Filtros</legend>
      <div className="grid gap-x-3 tablet:grid-cols-2">
        {selecao("Categoria", "categoriaId", <OpcoesDeCategoria categorias={props.categorias} />)}
        {selecao(
          "Conta",
          "contaId",
          props.contas.map((conta) => (
            <option key={conta.id} value={conta.id}>
              {conta.nome}
            </option>
          )),
        )}
        {selecao(
          "Situação",
          "estado",
          ESTADOS.map((estado) => <option key={estado}>{estado}</option>),
        )}
        {entrada("Valor mínimo (R$)", "valorMin", "text")}
        {entrada("Valor máximo (R$)", "valorMax", "text")}
        {entrada("De", "de", "date")}
        {entrada("Até", "ate", "date")}
      </div>
      {ativos > 0 && (
        <button
          type="button"
          className="botao mt-3"
          onClick={() => props.aoMudar({ ...SEM_FILTROS, q: filtros.q })}
        >
          Limpar filtros
        </button>
      )}
    </fieldset>
  );

  return (
    <div className="mt-4">
      <div className="flex items-end gap-2">
        <input
          ref={props.campo}
          type="search"
          aria-label="Buscar por descrição"
          placeholder="Buscar…"
          maxLength={200}
          className={`${CLASSE_CONTROLE} min-w-0 flex-1`}
          disabled={props.desligada}
          value={filtros.q}
          onChange={(e) => mudar("q", e.target.value)}
        />
        <button
          type="button"
          className="botao shrink-0"
          aria-expanded={aberto}
          disabled={props.desligada}
          onClick={() => setAberto(!aberto)}
        >
          {ativos > 0 ? `Filtros (${ativos})` : "Filtros"}
        </button>
      </div>
      {aberto && larga && campos}
      {aberto && !larga && (
        <Dialogo titulo="Filtros" folha aoFechar={() => setAberto(false)}>
          {campos}
        </Dialogo>
      )}
    </div>
  );
}
