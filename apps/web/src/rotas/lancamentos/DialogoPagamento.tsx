/** FFN-T03-CA-01 — data, valor e conta do pagamento; juros e desconto saem da diferença. */
import { ehDataIso, hojeEmSaoPaulo, lerCentavos } from "@famfinance/core";
import { useState, type FormEvent } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { Aviso } from "../../componentes/Estados";

import { paraCampo, pedir, rotuloPagar } from "./acoes";
import type { Lancamento, OpcaoConta } from "./tipos";

export function DialogoPagamento(props: {
  lancamento: Lancamento;
  contas: OpcaoConta[];
  aoFechar: () => void;
  aoPagar: (pago: Lancamento) => void;
}) {
  const { lancamento } = props;
  const contas = props.contas.filter((conta) => conta.arquivadaEm === null);
  const [pagoEm, setPagoEm] = useState(() => hojeEmSaoPaulo());
  const [valor, setValor] = useState(() => paraCampo(lancamento.valorCentavos));
  const [contaId, setContaId] = useState(
    () => (contas.find((conta) => conta.id === lancamento.contaId) ?? contas[0])?.id ?? "",
  );
  const [erros, setErros] = useState<{ pagoEm?: string; valor?: string; envio?: string }>({});
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const centavos = lerCentavos(valor);
    const novos = {
      ...(!ehDataIso(pagoEm) && { pagoEm: "Informe a data do pagamento." }),
      ...((centavos === undefined || centavos <= 0) && {
        valor: "Informe um valor maior que zero.",
      }),
    };
    setErros(novos);
    if (Object.keys(novos).length > 0) return;

    setEnviando(true);
    const resposta = await pedir(lancamento.id, "POST", {
      pagoEm,
      valorPagoCentavos: centavos,
      contaId,
    });
    setEnviando(false);
    if ("lancamento" in resposta) props.aoPagar(resposta.lancamento);
    else setErros({ envio: resposta.erro });
  }

  return (
    <Dialogo titulo={rotuloPagar(lancamento)} aoFechar={props.aoFechar}>
      <p className="mt-2 wrap-anywhere">{lancamento.descricao}</p>
      <form noValidate onSubmit={(evento) => void enviar(evento)}>
        <Campo rotulo="Data do pagamento" erro={erros.pagoEm}>
          {(ligacao) => (
            <input
              {...ligacao}
              type="date"
              className={CLASSE_CONTROLE}
              value={pagoEm}
              onChange={(e) => setPagoEm(e.target.value)}
            />
          )}
        </Campo>
        <Campo rotulo="Valor pago (R$)" erro={erros.valor}>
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
        <Campo rotulo="Conta">
          {(ligacao) => (
            <select
              {...ligacao}
              className={CLASSE_CONTROLE}
              value={contaId}
              onChange={(e) => setContaId(e.target.value)}
            >
              {contas.map((conta) => (
                <option key={conta.id} value={conta.id}>
                  {conta.nome}
                </option>
              ))}
            </select>
          )}
        </Campo>
        {erros.envio !== undefined && <Aviso alerta>{erros.envio}</Aviso>}
        <button type="submit" className="botao-primario mt-4 w-full" disabled={enviando}>
          Confirmar
        </button>
      </form>
    </Dialogo>
  );
}
