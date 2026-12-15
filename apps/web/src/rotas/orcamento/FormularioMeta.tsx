/** FFN-T06 — nova meta ligada a uma conta de reserva (FFN-B-028). */
import { formatarReais, gerarUlid, hojeEmSaoPaulo, lerCentavos } from "@famfinance/core";
import { useState, type FormEvent } from "react";

import { useConsulta } from "../../api";
import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { Aviso, Carregando } from "../../componentes/Estados";
import { CONFIRA_ANTES, useCriacaoSegura } from "../../criacao-segura";
import type { Conta } from "../contas/tipos";

/** Igual ao teto da API (R$ 100 milhões). */
const VALOR_MAXIMO_CENTAVOS = 10_000_000_000;
const ERRO_TETO = `O valor máximo é ${formatarReais(VALOR_MAXIMO_CENTAVOS)}.`;
const ERRO_PRAZO = "O prazo não pode ser anterior ao mês atual.";
const RESERVAS = ["investimento", "cofrinho", "cofre_fisico"];

type Erros = { nome?: string; valor?: string; prazo?: string; envio?: string };

export function FormularioMeta(props: { aoFechar: () => void; aoSalvar: () => void }) {
  // Uma chave por formulário: reenviar depois de uma falha não duplica (FFN-ADR-011).
  const [chave] = useState(() => gerarUlid());
  const contas = useConsulta<{ contas: Conta[] }>("/api/v1/contas");
  const [nome, setNome] = useState("");
  const [contaId, setContaId] = useState("");
  const [valor, setValor] = useState("");
  const [prazo, setPrazo] = useState("");
  const [visivelFilhos, setVisivelFilhos] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);
  const criar = useCriacaoSegura();

  const mesAtual = hojeEmSaoPaulo().slice(0, 7);
  const reservas =
    contas.estado === "ok"
      ? contas.dados.contas.filter((c) => RESERVAS.includes(c.tipo) && c.arquivadaEm === null)
      : [];
  const conta = contaId || reservas[0]?.id || "";

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const centavos = lerCentavos(valor);
    const novos: Erros = {
      ...(nome.trim() === "" && { nome: "Informe o nome da meta." }),
      ...(nome.trim().length > 60 && { nome: "Use até 60 caracteres no nome." }),
      ...((centavos === undefined || centavos <= 0) && {
        valor: "Informe um valor maior que zero.",
      }),
      ...(centavos !== undefined && centavos > VALOR_MAXIMO_CENTAVOS && { valor: ERRO_TETO }),
      ...(prazo !== "" && prazo < mesAtual && { prazo: ERRO_PRAZO }),
    };
    setErros(novos);
    if (centavos === undefined || conta === "" || Object.keys(novos).length > 0) {
      requestAnimationFrame(() =>
        formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    setEnviando(true);
    const resposta = await criar("/api/v1/metas", chave, {
      nome: nome.trim(),
      contaReservaId: conta,
      valorAlvoCentavos: centavos,
      ...(prazo !== "" && { prazo }),
      visivelFilhos,
    });
    setEnviando(false);
    if (resposta === "conferir") setErros({ envio: CONFIRA_ANTES });
    else if (resposta?.ok) props.aoSalvar();
    else if (resposta?.status === 422) {
      setErros({ envio: `${ERRO_PRAZO} A conta precisa ser uma reserva ativa.` });
    } else if (resposta?.status === 404) {
      setErros({ envio: "Essa conta não existe mais. Feche e tente de novo." });
    } else if (resposta?.status === 409) {
      setErros({ envio: "Esta meta mudou. Feche e confira a lista." });
    } else setErros({ envio: "Não conseguimos salvar. Confira a internet e tente de novo." });
  }

  return (
    <Dialogo titulo="Nova meta" aoFechar={props.aoFechar}>
      {contas.estado === "carregando" && <Carregando />}
      {contas.estado === "falha" && (
        <Aviso alerta>Não conseguimos carregar as contas. Feche e tente de novo.</Aviso>
      )}
      {contas.estado === "ok" && reservas.length === 0 && (
        <Aviso>
          Cadastre uma conta de reserva (investimento, cofrinho ou cofre em casa) em Contas para
          criar uma meta.
        </Aviso>
      )}
      {contas.estado === "ok" && reservas.length > 0 && (
        <form noValidate onSubmit={(evento) => void enviar(evento)}>
          <Campo rotulo="Nome" erro={erros.nome}>
            {(ligacao) => (
              <input
                {...ligacao}
                data-foco-inicial
                className={CLASSE_CONTROLE}
                maxLength={60}
                autoComplete="off"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            )}
          </Campo>
          <Campo rotulo="Conta de reserva">
            {(ligacao) => (
              <select
                {...ligacao}
                className={CLASSE_CONTROLE}
                value={conta}
                onChange={(e) => setContaId(e.target.value)}
              >
                {reservas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo rotulo="Valor alvo (R$)" erro={erros.valor}>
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
          <Campo rotulo="Prazo (mês, opcional)" erro={erros.prazo}>
            {(ligacao) => (
              <input
                {...ligacao}
                type="month"
                min={mesAtual}
                className={CLASSE_CONTROLE}
                value={prazo}
                onChange={(e) => setPrazo(e.target.value)}
              />
            )}
          </Campo>
          <label className="mt-3 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={visivelFilhos}
              onChange={(e) => setVisivelFilhos(e.target.checked)}
            />
            Visível aos filhos
          </label>
          {erros.envio !== undefined && <Aviso alerta>{erros.envio}</Aviso>}
          <button type="submit" className="botao-primario mt-4 w-full" disabled={enviando}>
            Salvar
          </button>
        </form>
      )}
    </Dialogo>
  );
}
