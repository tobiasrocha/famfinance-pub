/** FFN-T06 — uma categoria: limite editável no próprio campo, consumo e barra com texto. */
import { formatarReais, lerCentavos } from "@famfinance/core";
import { useId, useRef, useState } from "react";

import { CLASSE_CONTROLE } from "../../componentes/Campo";

import { faixaDoConsumo, type Faixa } from "./faixa";

export const ERRO_LIMITE = "Informe um valor igual ou maior que zero.";
/** Igual ao teto da API (R$ 100 milhões): a soma do painel não perde precisão. */
const LIMITE_MAXIMO_CENTAVOS = 10_000_000_000;
const ERRO_TETO = `O limite máximo é ${formatarReais(LIMITE_MAXIMO_CENTAVOS)}.`;

export type Resultado = "ok" | "invalido" | "falhou";

const emTexto = (centavos: number | null) =>
  centavos === null ? "" : (centavos / 100).toFixed(2).replace(".", ",");

const AVISO: Record<Faixa, { icone: string; texto: string; classe: string } | undefined> = {
  ok: undefined,
  "sem-limite": undefined,
  perto: { icone: "⚠", texto: "perto do limite", classe: "text-warning" },
  estourou: { icone: "✕", texto: "estourou", classe: "text-error" },
};
const PREENCHIMENTO: Record<Faixa, string> = {
  ok: "bg-primary",
  "sem-limite": "bg-primary",
  perto: "bg-warning",
  estourou: "bg-error",
};

export function LinhaDeOrcamento(props: {
  nome: string;
  filha: boolean;
  limiteCentavos: number | null;
  consumoCentavos: number;
  editavel: boolean;
  aoSalvar: (limiteCentavos: number | null) => Promise<Resultado>;
}) {
  const { nome, limiteCentavos: limite, consumoCentavos: consumo } = props;
  const id = useId();
  const [texto, setTexto] = useState(emTexto(limite));
  const [erro, setErro] = useState<string>();
  /** O que já foi enviado, para Enter seguido de sair do campo não gravar duas vezes. */
  const enviado = useRef<number | null | undefined>(limite);
  // Um limite novo vindo de fora (cópia, outra leitura) substitui o texto do campo.
  const [visto, setVisto] = useState(limite);
  if (visto !== limite) {
    setVisto(limite);
    setTexto(emTexto(limite));
    setErro(undefined);
    enviado.current = limite;
  }

  async function salvar() {
    const novo = texto.trim() === "" ? null : lerCentavos(texto);
    if (novo === undefined || (novo !== null && novo < 0)) {
      setErro(ERRO_LIMITE);
      return;
    }
    if (novo !== null && novo > LIMITE_MAXIMO_CENTAVOS) {
      setErro(ERRO_TETO);
      return;
    }
    if (novo === enviado.current) {
      setErro(undefined);
      return;
    }
    enviado.current = novo;
    const resultado = await props.aoSalvar(novo);
    if (resultado === "ok") {
      setErro(undefined);
      setTexto(emTexto(novo));
    } else {
      enviado.current = limite;
      setErro(resultado === "invalido" ? ERRO_LIMITE : "Não conseguimos salvar. Tente de novo.");
    }
  }

  const faixa = faixaDoConsumo(consumo, limite);
  const aviso = AVISO[faixa];
  const percentual =
    limite === null ? undefined : limite === 0 ? undefined : Math.floor((consumo * 100) / limite);
  const barra = limite === null ? 0 : Math.min(100, percentual ?? (consumo > 0 ? 100 : 0));
  const idErro = `${id}-erro`;

  return (
    <li className="min-w-0 rounded-md border border-border bg-surface p-3 tablet:grid tablet:grid-cols-[1fr_11rem_1fr] tablet:items-start tablet:gap-4">
      <p className={`wrap-break-word font-medium ${props.filha ? "pl-4" : ""}`}>{nome}</p>
      <div className="mt-2 tablet:mt-0">
        <label htmlFor={id} className="text-sm text-text-muted tablet:sr-only">
          Limite (R$)<span className="sr-only"> de {nome}</span>
        </label>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={`${CLASSE_CONTROLE} tablet:mt-0`}
          value={texto}
          disabled={!props.editavel}
          aria-invalid={erro !== undefined}
          aria-describedby={erro !== undefined ? idErro : undefined}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => void salvar()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void salvar();
            }
          }}
        />
        {erro !== undefined && (
          <p id={idErro} className="mt-1 text-sm text-error">
            {erro}
          </p>
        )}
      </div>
      <div className="mt-2 min-w-0 tablet:mt-0">
        <p>
          {limite === null ? (
            <>Consumo: {formatarReais(consumo)} · sem limite</>
          ) : (
            <>
              {formatarReais(consumo)} de {formatarReais(limite)}
              {percentual !== undefined && ` (${percentual}%)`}
            </>
          )}
        </p>
        {limite !== null && (
          <div
            role="progressbar"
            aria-label={`Consumo de ${nome}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={barra}
            aria-valuetext={`${formatarReais(consumo)} de ${formatarReais(limite)}`}
            className="mt-1 h-3 overflow-hidden rounded-full bg-border/30"
          >
            <div className={`h-full ${PREENCHIMENTO[faixa]}`} style={{ width: `${barra}%` }} />
          </div>
        )}
        {aviso !== undefined && (
          <p className={`mt-1 font-medium ${aviso.classe}`}>
            <span aria-hidden="true">{aviso.icone} </span>
            {aviso.texto}
          </p>
        )}
      </div>
    </li>
  );
}
