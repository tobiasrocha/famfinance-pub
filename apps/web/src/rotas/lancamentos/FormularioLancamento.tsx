/** FFN-T03 — novo lançamento (FFN-RF-002) ou correção de um existente (FFN-RF-004). */
import { ehDataIso, gerarUlid, hojeEmSaoPaulo, lerCentavos, mesesDepois } from "@famfinance/core";
import { useState, type FormEvent, type ReactNode } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { CONFIRA_ANTES, useCriacaoSegura } from "../../criacao-segura";
import { Aviso } from "../../componentes/Estados";
import { Link } from "../../navegacao";

import { paraCampo, pedir } from "./acoes";
import { OpcoesDeCategoria } from "./OpcoesDeCategoria";
import type { Lancamento, OpcaoCategoria, OpcaoConta, Tipo } from "./tipos";

type Erros = Partial<
  Record<
    "valor" | "categoria" | "conta" | "vencimento" | "pagoEm" | "parcelas" | "ate" | "envio",
    string
  >
>;

export function FormularioLancamento(props: {
  contas: OpcaoConta[];
  categorias: OpcaoCategoria[];
  aoFechar: () => void;
  /** `criado`: as parcelas, para o "Desfazer", ou o aviso de que vai se repetir. */
  aoSalvar: (vencimento: string, criado?: Lancamento[] | "repeticao") => void;
  /** Presente: corrige este lançamento. O tipo e o pagamento têm ações próprias. */
  lancamento?: Lancamento;
  acoes?: ReactNode;
}) {
  const atual = props.lancamento;
  const titulo = atual ? "Editar lançamento" : "Novo lançamento";
  // A conta e a categoria atuais continuam na lista mesmo se arquivadas.
  const contas = props.contas.filter(
    (conta) => conta.arquivadaEm === null || conta.id === atual?.contaId,
  );
  // Uma chave por formulário: reenviar depois de uma falha não duplica (FFN-ADR-011).
  const [chave] = useState(() => gerarUlid());
  const [hoje] = useState(() => hojeEmSaoPaulo());
  const [tipo, setTipo] = useState<Tipo>(atual?.tipo ?? "despesa");
  const [valor, setValor] = useState(() => (atual ? paraCampo(atual.valorCentavos) : ""));
  const [descricao, setDescricao] = useState(atual?.descricao ?? "");
  const [categoriaId, setCategoriaId] = useState(atual?.categoriaId ?? "");
  const [contaId, setContaId] = useState(atual?.contaId ?? contas[0]?.id ?? "");
  const [vencimento, setVencimento] = useState(atual?.vencimento ?? hoje);
  const [pago, setPago] = useState(false);
  const [pagoEm, setPagoEm] = useState(hoje);
  const [parcelado, setParcelado] = useState(false);
  const [parcelas, setParcelas] = useState("2");
  const [repetir, setRepetir] = useState(false);
  const [ate, setAte] = useState("");
  const [erros, setErros] = useState<Erros>({});
  const criar = useCriacaoSegura();
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const centavos = lerCentavos(valor);
    const novos: Erros = {
      ...((centavos === undefined || centavos <= 0) && {
        valor: "Informe um valor maior que zero.",
      }),
      ...(categoriaId === "" && { categoria: "Escolha uma categoria." }),
      ...(contaId === "" && { conta: "Escolha uma conta." }),
      ...(!ehDataIso(vencimento) && { vencimento: "Informe a data de vencimento." }),
      ...(pago && !ehDataIso(pagoEm) && { pagoEm: "Informe a data do pagamento." }),
      ...(parcelado &&
        !(
          Number.isInteger(Number(parcelas)) &&
          Number(parcelas) >= 2 &&
          Number(parcelas) <= 120
        ) && {
          parcelas: "Informe de 2 a 120 parcelas.",
        }),
      ...(repetir &&
        vencimento < mesesDepois(hoje, -12) && {
          vencimento: "Escolha uma data de até um ano atrás.",
        }),
      ...(repetir &&
        ate !== "" &&
        ate < vencimento && { ate: "A data final vem depois do primeiro vencimento." }),
    };
    setErros(novos);
    if (Object.keys(novos).length > 0) {
      // O foco vai ao primeiro campo com erro, depois de a tela marcar quais são.
      requestAnimationFrame(() =>
        formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    setEnviando(true);
    if (atual) {
      // Só o que mudou: a API confere conta e categoria apenas quando trocam.
      const mudancas = {
        ...(contaId !== atual.contaId && { contaId }),
        ...(categoriaId !== atual.categoriaId && { categoriaId }),
        ...(descricao.trim() !== atual.descricao && { descricao: descricao.trim() }),
        ...(centavos !== atual.valorCentavos && { valorCentavos: centavos }),
        ...(vencimento !== atual.vencimento && { vencimento }),
      };
      if (Object.keys(mudancas).length === 0) return props.aoFechar();
      const gravado = await pedir(atual.id, "PATCH", mudancas);
      setEnviando(false);
      if ("lancamento" in gravado) props.aoSalvar(vencimento);
      else setErros({ envio: gravado.erro });
      return;
    }
    const comum = {
      tipo,
      contaId,
      categoriaId,
      ...(descricao.trim() !== "" && { descricao: descricao.trim() }),
    };
    let rota = "lancamentos";
    let corpo: object = {
      ...comum,
      valorCentavos: centavos,
      vencimento,
      ...(pago && { pagoEm }),
    };
    if (parcelado) {
      rota = "parcelamentos";
      corpo = {
        ...comum,
        totalCentavos: centavos,
        parcelas: Number(parcelas),
        primeiroVencimento: vencimento,
      };
    } else if (repetir) {
      rota = "recorrencias";
      // O tipo vem da categoria.
      corpo = {
        contaId,
        categoriaId,
        ...(comum.descricao !== undefined && { descricao: comum.descricao }),
        valorCentavos: centavos,
        diaDoMes: Number(vencimento.slice(8)),
        inicio: vencimento,
        ...(ate !== "" && { fim: ate }),
      };
    }
    const resposta = await criar(`/api/v1/${rota}`, chave, corpo);
    setEnviando(false);
    if (resposta === "conferir") {
      setErros({ envio: CONFIRA_ANTES });
    } else if (!resposta?.ok) {
      setErros({ envio: "Não conseguimos salvar. Confira a internet e tente de novo." });
    } else if (parcelado) {
      const { lancamentos } = (await resposta.json()) as { lancamentos: Lancamento[] };
      props.aoSalvar(vencimento, lancamentos);
    } else {
      props.aoSalvar(vencimento, repetir ? "repeticao" : undefined);
    }
  }

  if (contas.length === 0) {
    return (
      <Dialogo titulo={titulo} aoFechar={props.aoFechar}>
        <Aviso>
          <p>Cadastre uma conta antes de lançar.</p>
          <Link para="/contas" className="link inline-flex min-h-11 items-center">
            Ir para Contas
          </Link>
        </Aviso>
      </Dialogo>
    );
  }

  return (
    <Dialogo titulo={titulo} aoFechar={props.aoFechar} gaveta={atual !== undefined}>
      <form noValidate onSubmit={(evento) => void enviar(evento)}>
        {!atual && (
          <fieldset className="mt-3 flex gap-4">
            <legend className="font-medium">Tipo</legend>
            {(["despesa", "receita"] as const).map((opcao) => (
              <label key={opcao} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="tipo"
                  className="size-5"
                  checked={tipo === opcao}
                  onChange={() => {
                    setTipo(opcao);
                    setCategoriaId("");
                  }}
                />
                {opcao === "despesa" ? "Despesa" : "Receita"}
              </label>
            ))}
          </fieldset>
        )}
        <Campo
          rotulo={parcelado ? "Valor total (R$)" : "Valor (R$)"}
          erro={erros.valor}
          dica={
            atual && atual.jurosDescontoCentavos !== 0
              ? "Paga com juros ou desconto. Para mudar o valor, desfaça o pagamento."
              : undefined
          }
        >
          {(ligacao) => (
            <input
              {...ligacao}
              className={CLASSE_CONTROLE}
              inputMode="decimal"
              autoComplete="off"
              readOnly={atual !== undefined && atual.jurosDescontoCentavos !== 0}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          )}
        </Campo>
        <Campo rotulo="Descrição (opcional)">
          {(ligacao) => (
            <input
              {...ligacao}
              className={CLASSE_CONTROLE}
              maxLength={200}
              autoComplete="off"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          )}
        </Campo>
        <Campo rotulo="Categoria" erro={erros.categoria}>
          {(ligacao) => (
            <select
              {...ligacao}
              className={CLASSE_CONTROLE}
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
            >
              <option value="">Escolha…</option>
              <OpcoesDeCategoria
                categorias={props.categorias.filter(
                  (categoria) =>
                    categoria.tipo === tipo &&
                    (categoria.arquivadaEm === null || categoria.id === atual?.categoriaId),
                )}
              />
            </select>
          )}
        </Campo>
        <Campo rotulo="Conta" erro={erros.conta}>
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
        <Campo
          rotulo={parcelado || repetir ? "Primeiro vencimento" : "Vencimento"}
          erro={erros.vencimento}
        >
          {(ligacao) => (
            <input
              {...ligacao}
              type="date"
              className={CLASSE_CONTROLE}
              value={vencimento}
              onChange={(e) => setVencimento(e.target.value)}
            />
          )}
        </Campo>
        {!atual && !pago && !repetir && (
          <label className="mt-2 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={parcelado}
              onChange={(e) => setParcelado(e.target.checked)}
            />
            Parcelar em várias vezes
          </label>
        )}
        {parcelado && (
          <Campo rotulo="Número de parcelas" erro={erros.parcelas}>
            {(ligacao) => (
              <input
                {...ligacao}
                className={CLASSE_CONTROLE}
                inputMode="numeric"
                autoComplete="off"
                value={parcelas}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setParcelas(e.target.value)}
              />
            )}
          </Campo>
        )}
        {!atual && !pago && !parcelado && (
          <label className="mt-2 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={repetir}
              onChange={(e) => setRepetir(e.target.checked)}
            />
            Repetir todo mês
          </label>
        )}
        {repetir && (
          <Campo rotulo="Repetir até (opcional)" erro={erros.ate}>
            {(ligacao) => (
              <input
                {...ligacao}
                type="date"
                className={CLASSE_CONTROLE}
                value={ate}
                onChange={(e) => setAte(e.target.value)}
              />
            )}
          </Campo>
        )}
        {!atual && !parcelado && !repetir && (
          <label className="mt-2 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={pago}
              onChange={(e) => setPago(e.target.checked)}
            />
            {tipo === "despesa" ? "Já foi pago" : "Já foi recebido"}
          </label>
        )}
        {pago && (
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
        )}
        {erros.envio !== undefined && <Aviso alerta>{erros.envio}</Aviso>}
        <button type="submit" className="botao-primario mt-4 w-full" disabled={enviando}>
          Salvar
        </button>
      </form>
      {props.acoes}
    </Dialogo>
  );
}
