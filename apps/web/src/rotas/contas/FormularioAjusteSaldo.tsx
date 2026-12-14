/** FFN-T07 — atualizar o saldo de uma reserva; o servidor calcula e grava o rendimento. */
import { ehDataIso, formatarReais, gerarUlid, hojeEmSaoPaulo, lerCentavos } from "@famfinance/core";
import { useState, type FormEvent } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { Aviso } from "../../componentes/Estados";
import { CONFIRA_ANTES, useCriacaoSegura } from "../../criacao-segura";

import type { Conta } from "./tipos";

type Erros = { valor?: string; data?: string; envio?: string };

export function FormularioAjusteSaldo(props: {
  reservas: Conta[];
  aoFechar: () => void;
  aoSalvar: (rendimentoCentavos: number) => void;
}) {
  const { reservas } = props;
  // Uma chave por formulário: reenviar depois de uma falha não duplica (FFN-ADR-011).
  const [chave] = useState(() => gerarUlid());
  const [contaId, setContaId] = useState(reservas[0]?.id ?? "");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(() => hojeEmSaoPaulo());
  const [erros, setErros] = useState<Erros>({});
  const criar = useCriacaoSegura();
  const [enviando, setEnviando] = useState(false);

  const atual = reservas.find((c) => c.id === contaId)?.saldoCentavos ?? 0;
  const novo = lerCentavos(valor);
  const rendimento = novo === undefined || novo < 0 ? undefined : novo - atual;

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const novos: Erros = {
      ...((novo === undefined || novo < 0) && {
        valor: "Informe um valor igual ou maior que zero.",
      }),
      ...(novo === atual && { valor: "O saldo não mudou." }),
      ...(!ehDataIso(data) && { data: "Informe a data." }),
    };
    setErros(novos);
    if (novo === undefined || Object.keys(novos).length > 0) {
      requestAnimationFrame(() =>
        formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    setEnviando(true);
    const resposta = await criar(`/api/v1/contas/${contaId}/ajustes`, chave, {
      novoSaldoCentavos: novo,
      data,
    });
    setEnviando(false);
    if (resposta === "conferir") setErros({ envio: CONFIRA_ANTES });
    else if (resposta?.status === 409) {
      setErros({ envio: "O saldo mudou. Confira e tente de novo." });
    } else if (resposta?.ok) {
      const { rendimentoCentavos } = (await resposta.json()) as { rendimentoCentavos: number };
      props.aoSalvar(rendimentoCentavos);
    } else setErros({ envio: "Não conseguimos salvar. Confira a internet e tente de novo." });
  }

  return (
    <Dialogo titulo="Atualizar saldo" aoFechar={props.aoFechar}>
      <form noValidate onSubmit={(evento) => void enviar(evento)}>
        <Campo rotulo="Conta">
          {(ligacao) => (
            <select
              {...ligacao}
              data-foco-inicial
              className={CLASSE_CONTROLE}
              value={contaId}
              onChange={(e) => setContaId(e.target.value)}
            >
              {reservas.map((conta) => (
                <option key={conta.id} value={conta.id}>
                  {conta.nome}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <p className="mt-2">Saldo atual: {formatarReais(atual)}</p>
        <Campo rotulo="Novo saldo (R$)" erro={erros.valor}>
          {(ligacao) => (
            <input
              {...ligacao}
              className={CLASSE_CONTROLE}
              inputMode="decimal"
              autoComplete="off"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          )}
        </Campo>
        <p role="status" className="mt-2 min-h-6">
          {rendimento !== undefined &&
            rendimento !== 0 &&
            `Rendimento: ${rendimento > 0 ? "+" : "-"}${formatarReais(Math.abs(rendimento))}`}
        </p>
        <Campo rotulo="Data" erro={erros.data}>
          {(ligacao) => (
            <input
              {...ligacao}
              type="date"
              max={hojeEmSaoPaulo()}
              className={CLASSE_CONTROLE}
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          )}
        </Campo>
        {erros.envio !== undefined && <Aviso alerta>{erros.envio}</Aviso>}
        <button type="submit" className="botao-primario mt-4 w-full" disabled={enviando}>
          Salvar
        </button>
      </form>
    </Dialogo>
  );
}
