/** FFN-T06 — meta de poupança mensal da família, em % da receita (FFN-B-048). */
import { useId, useState, type FormEvent } from "react";

import { copiaSalva, useConsulta, useOnline } from "../../api";
import { CLASSE_CONTROLE } from "../../componentes/Campo";
import { Aviso, Carregando } from "../../componentes/Estados";

const URL_META = "/api/v1/meta-poupanca";
const ERRO_PERCENTUAL = "Informe um número inteiro de 1 a 100.";

interface Resposta {
  percentual: number | null;
}

/** Vazio remove (`null`); `undefined` é valor inválido. */
function lerPercentual(texto: string): number | null | undefined {
  const limpo = texto.trim();
  if (limpo === "") return null;
  const valor = Number(limpo);
  return /^\d+$/.test(limpo) && valor >= 1 && valor <= 100 ? valor : undefined;
}

export function MetaPoupanca({ anunciar }: { anunciar: (texto: string) => void }) {
  const [revisao, setRevisao] = useState(0);
  const meta = useConsulta<Resposta>(URL_META, revisao);

  if (meta.estado === "carregando") return <Carregando />;
  if (meta.estado === "falha" && meta.status === 403) return null;
  // Se a releitura depois de salvar falhar, o formulário continua na tela, com o foco.
  const dados =
    meta.estado === "ok" ? meta.dados : revisao > 0 ? copiaSalva<Resposta>(URL_META) : undefined;
  if (dados) {
    return (
      <Formulario
        inicial={dados.percentual}
        anunciar={anunciar}
        // Consulta de novo para a cópia da sessão não ficar com o valor antigo.
        aoSalvar={() => setRevisao((n) => n + 1)}
      />
    );
  }
  return (
    <Aviso alerta>
      <p>Não conseguimos carregar a meta de poupança.</p>
      <button type="button" className="botao mt-2" onClick={() => setRevisao((n) => n + 1)}>
        Tentar de novo
      </button>
    </Aviso>
  );
}

function Formulario(props: {
  inicial: number | null;
  anunciar: (texto: string) => void;
  aoSalvar: () => void;
}) {
  const id = useId();
  const online = useOnline();
  const [salvo, setSalvo] = useState(props.inicial);
  const [texto, setTexto] = useState(props.inicial?.toString() ?? "");
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const percentual = lerPercentual(texto);
    if (percentual === undefined) {
      setErro(ERRO_PERCENTUAL);
      return;
    }
    setErro(undefined);
    setEnviando(true);
    const resposta = await fetch(URL_META, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ percentual }),
    }).catch(() => undefined);
    setEnviando(false);
    if (!resposta?.ok) {
      setErro(
        resposta?.status === 422 ? ERRO_PERCENTUAL : "Não conseguimos salvar. Tente de novo.",
      );
      return;
    }
    setSalvo(percentual);
    setTexto(percentual?.toString() ?? "");
    props.aoSalvar();
    props.anunciar(
      percentual === null ? "Meta de poupança removida." : "Meta de poupança salva.",
    );
  }

  const idErro = `${id}-erro`;

  return (
    <form noValidate className="mt-3" onSubmit={(e) => void enviar(e)}>
      <label htmlFor={id} className="font-medium">
        Meta de poupança (% da receita)
      </label>
      <div className="flex items-end gap-2">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className={`${CLASSE_CONTROLE} min-w-0`}
          value={texto}
          disabled={!online}
          readOnly={enviando}
          aria-invalid={erro !== undefined}
          aria-describedby={erro !== undefined ? idErro : undefined}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button type="submit" className="botao" disabled={!online} aria-disabled={enviando}>
          Salvar
        </button>
      </div>
      {erro !== undefined && (
        <p id={idErro} role="alert" className="mt-1 text-sm text-error">
          {erro}
        </p>
      )}
      <p className="mt-1 text-sm text-text-muted">
        {salvo === null
          ? "Sem meta de poupança."
          : `Meta da família: poupar ${salvo}% da receita do mês`}
      </p>
    </form>
  );
}
