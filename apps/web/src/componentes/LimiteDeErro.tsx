/** FFN-12-CA-01 — falha ao montar uma tela não derruba o menu nem o cabeçalho. */
import { Component, type ReactNode } from "react";

import { Aviso } from "./Estados";

type Props = { caminho: string; children: ReactNode };

export class LimiteDeErro extends Component<Props, { falhou: boolean }> {
  override state = { falhou: false };

  static getDerivedStateFromError() {
    return { falhou: true };
  }

  // Trocar de tela limpa o erro. Uma `key` remontaria também as telas sem erro (a Ajuda
  // perderia a busca ao trocar de artigo).
  override componentDidUpdate(antes: Props, estadoAntes: { falhou: boolean }) {
    if (estadoAntes.falhou && antes.caminho !== this.props.caminho) {
      this.setState({ falhou: false });
    }
  }

  override render() {
    if (!this.state.falhou) return this.props.children;
    return (
      <Aviso alerta>
        <p>Algo deu errado nesta tela.</p>
        <button type="button" className="botao mt-2" onClick={() => window.location.reload()}>
          Recarregar
        </button>
      </Aviso>
    );
  }
}
