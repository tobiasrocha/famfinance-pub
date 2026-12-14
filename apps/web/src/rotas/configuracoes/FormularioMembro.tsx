/** FFN-T10 — cadastro de membro e troca de e-mail ou papel. */
import { useState, type FormEvent } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { Aviso } from "../../componentes/Estados";

import { PAPEIS, type Membro, type Papel } from "./tipos";

export function FormularioMembro(props: {
  /** Sem membro, é um cadastro novo. */
  membro?: Membro | undefined;
  aoFechar: () => void;
  /** `emailNovo` quando o Access também precisa conhecer o endereço. */
  aoSalvar: (emailNovo: string | undefined) => void;
}) {
  const { membro } = props;
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState(membro?.email ?? "");
  const [papel, setPapel] = useState<Papel>(membro?.papel ?? "adulto");
  const [erros, setErros] = useState<{ email?: string; envio?: string }>({});
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const endereco = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(endereco)) {
      setErros({ email: "Esse e-mail não parece válido." });
      requestAnimationFrame(() =>
        formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setErros({});

    const mudancas = {
      ...(endereco !== membro?.email && { email: endereco }),
      ...(papel !== membro?.papel && { papel }),
    };
    if (membro && Object.keys(mudancas).length === 0) return props.aoFechar();

    setEnviando(true);
    const resposta = await fetch(membro ? `/api/v1/membros/${membro.id}` : "/api/v1/membros", {
      method: membro ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        membro
          ? mudancas
          : { email: endereco, papel, ...(nome.trim() !== "" && { nome: nome.trim() }) },
      ),
    }).catch(() => undefined);
    setEnviando(false);

    if (resposta?.ok) {
      props.aoSalvar(endereco === membro?.email ? undefined : endereco);
    } else if (resposta?.status === 409) {
      setErros({ email: "Já existe um membro com esse e-mail." });
    } else if (resposta?.status === 403) {
      setErros({ envio: "Só o administrador pode fazer isso." });
    } else {
      setErros({ envio: "Não conseguimos salvar. Confira a internet e tente de novo." });
    }
  }

  return (
    <Dialogo
      titulo={membro ? `Editar ${membro.nome}` : "Cadastrar membro"}
      aoFechar={props.aoFechar}
    >
      <form noValidate onSubmit={(evento) => void enviar(evento)}>
        {!membro && (
          <Campo rotulo="Nome (opcional)">
            {(ligacao) => (
              <input
                {...ligacao}
                className={CLASSE_CONTROLE}
                maxLength={100}
                autoComplete="off"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            )}
          </Campo>
        )}
        <Campo rotulo="E-mail" erro={erros.email}>
          {(ligacao) => (
            <input
              {...ligacao}
              type="email"
              className={CLASSE_CONTROLE}
              maxLength={254}
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Campo>
        <Campo rotulo="Papel">
          {(ligacao) => (
            <select
              {...ligacao}
              className={CLASSE_CONTROLE}
              value={papel}
              onChange={(e) => setPapel(e.target.value as Papel)}
            >
              {Object.entries(PAPEIS)
                // Administrador só por promoção de quem já é membro (FFN-T10-CA-14).
                .filter(([valor]) => membro !== undefined || valor !== "administrador")
                .map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
            </select>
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
