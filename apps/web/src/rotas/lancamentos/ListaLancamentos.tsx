/** FFN-T03 — cards no celular; tabela de 4 colunas no tablet e de 6 no desktop. */
import { formatarReais } from "@famfinance/core";
import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

import { diaMes, rotuloPagar } from "./acoes";
import type { Lancamento } from "./tipos";

export interface AcoesDaLista {
  /** Falso sem internet: a lista fica só para leitura. */
  podeAgir: boolean;
  abrir: (item: Lancamento) => void;
  pagar: (item: Lancamento) => void;
  cancelar: (item: Lancamento) => void;
}

export function useTela(largura: "tablet" | "desktop"): boolean {
  // Os mesmos pontos de quebra dos design tokens, lidos do CSS.
  const consulta = `(min-width: ${getComputedStyle(document.documentElement).getPropertyValue(`--breakpoint-${largura}`)})`;
  return useSyncExternalStore(
    (avisar) => {
      const media = window.matchMedia(consulta);
      media.addEventListener("change", avisar);
      return () => media.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
  );
}

const ICONES = { previsto: "○", pago: "●", conciliado: "✓", cancelado: "✕" } as const;

function Estado({ estado }: { estado: Lancamento["estado"] }) {
  return (
    <span className="text-sm text-text-muted">
      <span aria-hidden="true">{ICONES[estado]} </span>
      {estado}
    </span>
  );
}

// No pago, o que saiu ou entrou de fato, com juros ou desconto.
const valor = (item: Lancamento) =>
  `${item.tipo === "despesa" ? "-" : "+"}${formatarReais(item.valorCentavos + item.jurosDescontoCentavos)}`;

/** `P` paga o item que tem o foco (FFN-T03). */
const teclaP = (item: Lancamento, acoes: AcoesDaLista) => (evento: KeyboardEvent) => {
  if (evento.key.toLowerCase() !== "p" || evento.ctrlKey || evento.metaKey || evento.altKey) return;
  if (item.estado !== "previsto" || !acoes.podeAgir) return;
  evento.preventDefault();
  acoes.pagar(item);
};

/** Abre o detalhe; sem internet vira texto. */
function Descricao({ item, acoes }: { item: Lancamento; acoes: AcoesDaLista }) {
  return (
    <button
      type="button"
      className="min-h-11 text-left font-medium underline wrap-anywhere"
      disabled={!acoes.podeAgir}
      onClick={() => acoes.abrir(item)}
    >
      {item.descricao}
    </button>
  );
}

function BotaoPagar({ item, acoes }: { item: Lancamento; acoes: AcoesDaLista }) {
  if (item.estado !== "previsto") return null;
  return (
    <button
      type="button"
      className="botao"
      disabled={!acoes.podeAgir}
      onClick={() => acoes.pagar(item)}
    >
      {rotuloPagar(item)}
    </button>
  );
}

/** Deslizar para a esquerda revela "Cancelar"; o mesmo botão existe no detalhe. */
function Cartao(props: { item: Lancamento; acoes: AcoesDaLista; children: ReactNode }) {
  const { item, acoes } = props;
  const [revelado, setRevelado] = useState(false);
  const inicio = useRef({ x: 0, y: 0 });
  return (
    <li
      className="touch-pan-y rounded-md border border-border bg-surface p-3"
      onKeyDown={teclaP(item, acoes)}
      onPointerDown={(e) => (inicio.current = { x: e.clientX, y: e.clientY })}
      onPointerUp={(e) => {
        const dx = e.clientX - inicio.current.x;
        if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(e.clientY - inicio.current.y)) return;
        setRevelado(dx < 0);
      }}
    >
      {props.children}
      <div className="mt-1 flex flex-wrap justify-end gap-2">
        <BotaoPagar item={item} acoes={acoes} />
        {revelado && item.estado === "previsto" && (
          <button
            type="button"
            className="botao"
            disabled={!acoes.podeAgir}
            onClick={() => acoes.cancelar(item)}
          >
            Cancelar
          </button>
        )}
      </div>
    </li>
  );
}

export function ListaLancamentos(props: {
  itens: Lancamento[];
  categorias: Map<string, string>;
  contas: Map<string, string>;
  acoes: AcoesDaLista;
}) {
  const tabela = useTela("tablet");
  const completa = useTela("desktop");
  const categoria = (item: Lancamento) => props.categorias.get(item.categoriaId ?? "") ?? "—";

  if (!tabela) {
    return (
      <ul role="list" className="mt-4 space-y-2">
        {props.itens.map((item) => (
          <Cartao key={item.id} item={item} acoes={props.acoes}>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0">
                <Descricao item={item} acoes={props.acoes} />
              </p>
              <p className="shrink-0 font-semibold">{valor(item)}</p>
            </div>
            <p className="text-sm text-text-muted">
              {diaMes(item.vencimento)} · {categoria(item)}
            </p>
            <Estado estado={item.estado} />
          </Cartao>
        ))}
      </ul>
    );
  }

  return (
    <table className="mt-4 w-full border-collapse text-left">
      <caption className="sr-only">Lançamentos do mês</caption>
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className="py-2 pr-3">
            Data
          </th>
          <th scope="col" className="py-2 pr-3">
            Descrição
          </th>
          <th scope="col" className="py-2 pr-3">
            Categoria
          </th>
          {completa && (
            <>
              <th scope="col" className="py-2 pr-3">
                Conta
              </th>
              <th scope="col" className="py-2 pr-3">
                Estado
              </th>
            </>
          )}
          <th scope="col" className="py-2 text-right">
            Valor
          </th>
        </tr>
      </thead>
      <tbody>
        {props.itens.map((item) => (
          <tr
            key={item.id}
            className="border-b border-border align-top"
            onKeyDown={teclaP(item, props.acoes)}
          >
            <td className="py-2 pr-3">{diaMes(item.vencimento)}</td>
            <td className="py-2 pr-3 wrap-anywhere">
              <Descricao item={item} acoes={props.acoes} />
              {!completa && (
                <span className="block">
                  <Estado estado={item.estado} />
                </span>
              )}
              <span className="block">
                <BotaoPagar item={item} acoes={props.acoes} />
              </span>
            </td>
            <td className="py-2 pr-3">{categoria(item)}</td>
            {completa && (
              <>
                <td className="py-2 pr-3 wrap-anywhere">{props.contas.get(item.contaId) ?? "—"}</td>
                <td className="py-2 pr-3">
                  <Estado estado={item.estado} />
                </td>
              </>
            )}
            <td className="py-2 text-right font-semibold whitespace-nowrap">{valor(item)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
