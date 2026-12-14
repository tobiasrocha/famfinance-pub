/** FFN-T07 — cadastro e edição de conta. O tipo não muda depois de criado. */
import { formatarReais, gerarUlid, lerCentavos } from "@famfinance/core";
import { useState, type FormEvent } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { Aviso } from "../../componentes/Estados";

import { BANCOS, TIPOS, type Conta } from "./tipos";

type Erros = { nome?: string; finalConta?: string; saldo?: string; envio?: string };

const paraCampo = (centavos: number) => formatarReais(Math.abs(centavos)).replace("R$", "").trim();

export function FormularioConta(props: {
  conta?: Conta | undefined;
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const { conta } = props;
  // Uma chave por formulário: reenviar depois de uma falha não duplica (FFN-ADR-011).
  const [chave] = useState(() => gerarUlid());
  const [nome, setNome] = useState(conta?.nome ?? "");
  const [tipo, setTipo] = useState(conta?.tipo ?? "corrente");
  const [banco, setBanco] = useState(conta?.banco ?? "");
  const [finalConta, setFinalConta] = useState(conta?.finalConta ?? "");
  const [saldo, setSaldo] = useState(paraCampo(conta?.saldoInicialCentavos ?? 0));
  // O teclado numérico do celular não tem o sinal de menos.
  const [devendo, setDevendo] = useState((conta?.saldoInicialCentavos ?? 0) < 0);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const valor = lerCentavos(saldo);
    const novos: Erros = {
      ...(nome.trim() === "" && { nome: "Dê um nome à conta." }),
      ...(!/^(\d{4})?$/.test(finalConta) && {
        finalConta: "Informe os 4 dígitos ou deixe vazio.",
      }),
      ...(valor === undefined && { saldo: "Use o formato 1.234,56." }),
    };
    setErros(novos);
    if (valor === undefined || Object.keys(novos).length > 0) {
      // O foco vai ao primeiro campo com erro, depois de a tela marcar quais são.
      requestAnimationFrame(() =>
        formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    setEnviando(true);
    const corpo = {
      nome: nome.trim(),
      ...(conta === undefined && { tipo }),
      banco: banco === "" ? null : banco,
      finalConta: finalConta === "" ? null : finalConta,
      saldoInicialCentavos: devendo && valor !== 0 ? -Math.abs(valor) : valor,
    };
    const resposta = await fetch(conta ? `/api/v1/contas/${conta.id}` : "/api/v1/contas", {
      method: conta ? "PATCH" : "POST",
      headers: {
        "content-type": "application/json",
        ...(conta === undefined && { "idempotency-key": chave }),
      },
      body: JSON.stringify(corpo),
    }).catch(() => undefined);
    setEnviando(false);
    if (resposta?.ok) props.aoSalvar();
    else setErros({ envio: "Não conseguimos salvar. Confira a internet e tente de novo." });
  }

  return (
    <Dialogo titulo={conta ? "Editar conta" : "Nova conta"} aoFechar={props.aoFechar}>
      <form noValidate onSubmit={(evento) => void enviar(evento)}>
        <Campo rotulo="Nome" erro={erros.nome}>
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
        <Campo rotulo="Tipo">
          {(ligacao) => (
            <select
              {...ligacao}
              className={CLASSE_CONTROLE}
              disabled={conta !== undefined}
              value={tipo}
              onChange={(e) => {
                setTipo(e.target.value as Conta["tipo"]);
                setDevendo(e.target.value === "cartao");
              }}
            >
              {Object.entries(TIPOS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo rotulo="Banco">
          {(ligacao) => (
            <select
              {...ligacao}
              className={CLASSE_CONTROLE}
              value={banco}
              onChange={(e) => setBanco(e.target.value)}
            >
              <option value="">Nenhum</option>
              {Object.entries(BANCOS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo rotulo="4 últimos dígitos (opcional)" erro={erros.finalConta}>
          {(ligacao) => (
            <input
              {...ligacao}
              className={CLASSE_CONTROLE}
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              value={finalConta}
              onChange={(e) => setFinalConta(e.target.value)}
            />
          )}
        </Campo>
        <Campo rotulo="Saldo inicial (R$)" erro={erros.saldo}>
          {(ligacao) => (
            <input
              {...ligacao}
              className={CLASSE_CONTROLE}
              inputMode="decimal"
              autoComplete="off"
              value={saldo}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setSaldo(e.target.value)}
            />
          )}
        </Campo>
        <label className="mt-2 flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5"
            checked={devendo}
            onChange={(e) => setDevendo(e.target.checked)}
          />
          Estou devendo este valor
        </label>
        {erros.envio !== undefined && <Aviso alerta>{erros.envio}</Aviso>}
        <button type="submit" className="botao-primario mt-4 w-full" disabled={enviando}>
          Salvar
        </button>
      </form>
    </Dialogo>
  );
}
