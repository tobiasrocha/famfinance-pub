/** FFN-T07 — transferência entre as contas ativas; o servidor decide o tipo. */
import { ehDataIso, gerarUlid, hojeEmSaoPaulo, lerCentavos } from "@famfinance/core";
import { useState, type FormEvent } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { CONFIRA_ANTES, useCriacaoSegura } from "../../criacao-segura";
import { Aviso } from "../../componentes/Estados";

import type { Conta } from "./tipos";

type Erros = { destino?: string; valor?: string; data?: string; envio?: string };

export function FormularioTransferencia(props: {
  contas: Conta[];
  aoFechar: () => void;
  aoSalvar: (transferencia: { id: string; valorCentavos: number }) => void;
}) {
  const { contas } = props;
  // Uma chave por formulário: reenviar depois de uma falha não duplica (FFN-ADR-011).
  const [chave] = useState(() => gerarUlid());
  const [origem, setOrigem] = useState(
    () => (contas.find((c) => c.tipo === "corrente") ?? contas[0])?.id ?? "",
  );
  const [destino, setDestino] = useState("");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(() => hojeEmSaoPaulo());
  const [erros, setErros] = useState<Erros>({});
  const criar = useCriacaoSegura();
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const centavos = lerCentavos(valor);
    const novos: Erros = {
      ...(destino === "" && { destino: "Escolha a conta de destino." }),
      ...(destino === origem && { destino: "Escolha contas diferentes." }),
      ...((centavos === undefined || centavos <= 0) && {
        valor: "Informe um valor maior que zero.",
      }),
      ...(!ehDataIso(data) && { data: "Informe a data." }),
    };
    setErros(novos);
    if (centavos === undefined || Object.keys(novos).length > 0) {
      requestAnimationFrame(() =>
        formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    setEnviando(true);
    const resposta = await criar("/api/v1/transferencias", chave, {
      contaOrigemId: origem,
      contaDestinoId: destino,
      valorCentavos: centavos,
      data,
    });
    setEnviando(false);
    if (resposta === "conferir") setErros({ envio: CONFIRA_ANTES });
    else if (resposta?.ok) props.aoSalvar({ id: chave, valorCentavos: centavos });
    else setErros({ envio: "Não conseguimos salvar. Confira a internet e tente de novo." });
  }

  const opcoes = contas.map((conta) => (
    <option key={conta.id} value={conta.id}>
      {conta.nome}
    </option>
  ));

  return (
    <Dialogo titulo="Transferir" aoFechar={props.aoFechar}>
      <form noValidate onSubmit={(evento) => void enviar(evento)}>
        <Campo rotulo="Da conta">
          {(ligacao) => (
            <select
              {...ligacao}
              data-foco-inicial
              className={CLASSE_CONTROLE}
              value={origem}
              onChange={(e) => setOrigem(e.target.value)}
            >
              {opcoes}
            </select>
          )}
        </Campo>
        <Campo rotulo="Para a conta" erro={erros.destino}>
          {(ligacao) => (
            <select
              {...ligacao}
              className={CLASSE_CONTROLE}
              value={destino}
              onChange={(e) => setDestino(e.target.value)}
            >
              <option value="">Escolha…</option>
              {opcoes}
            </select>
          )}
        </Campo>
        <Campo rotulo="Valor (R$)" erro={erros.valor}>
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
        <Campo rotulo="Data" erro={erros.data}>
          {(ligacao) => (
            <input
              {...ligacao}
              type="date"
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
