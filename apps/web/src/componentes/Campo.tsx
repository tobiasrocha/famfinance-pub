/** Rótulo, controle e erro ligados para o leitor de tela. */
import { useId, type ReactNode } from "react";

export const CLASSE_CONTROLE =
  "mt-1 block min-h-11 w-full rounded-md border border-border bg-surface px-3 disabled:opacity-50";

export interface Ligacao {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
}

export function Campo(props: {
  rotulo: string;
  erro?: string | undefined;
  /** Explicação ligada ao controle. */
  dica?: string | undefined;
  children: (ligacao: Ligacao) => ReactNode;
}) {
  const id = useId();
  const idErro = `${id}-erro`;
  const idDica = `${id}-dica`;
  const descricao = [props.dica !== undefined && idDica, props.erro !== undefined && idErro].filter(
    Boolean,
  );

  return (
    <div className="mt-3">
      <label htmlFor={id} className="font-medium">
        {props.rotulo}
      </label>
      {props.children({
        id,
        "aria-invalid": props.erro !== undefined,
        "aria-describedby": descricao.join(" ") || undefined,
      })}
      {props.dica !== undefined && (
        <p id={idDica} className="mt-1 text-sm text-text-muted">
          {props.dica}
        </p>
      )}
      {props.erro !== undefined && (
        <p id={idErro} className="mt-1 text-sm text-error">
          {props.erro}
        </p>
      )}
    </div>
  );
}
