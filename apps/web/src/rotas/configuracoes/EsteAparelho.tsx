/** FFN-T10 — liga o cartão "Este aparelho" à fila e ao armazenamento reais. */
import { useState } from "react";

import { useOnline } from "../../api";
import { limparAparelho } from "../../offline/limpar-aparelho";
import { CAMINHO_SAIR } from "../acesso/EntreComGoogle";
import { contarNaoEnviadas, enviarFila } from "../lancar/envio";

import { CartaoEsteAparelho, type Fase } from "./CartaoEsteAparelho";
import { encerrarSessao, sairEApagar } from "./sair-e-apagar";

export function EsteAparelho() {
  const online = useOnline();
  const [fase, setFase] = useState<Fase>({ tipo: "inicial" });

  async function apagar(mesmoAssim: boolean) {
    setFase({ tipo: online && !mesmoAssim && contarNaoEnviadas() > 0 ? "enviando" : "apagando" });
    const resultado = await sairEApagar(
      { online, contarNaoEnviadas, enviarFila, limparAparelho },
      { mesmoAssim },
    );
    setFase(resultado);
    encerrarSessao(resultado, online, () => window.location.assign(CAMINHO_SAIR));
  }

  return (
    <CartaoEsteAparelho
      fase={fase}
      online={online}
      aoPedir={() => setFase({ tipo: "confirmando" })}
      aoConfirmar={() => void apagar(false)}
      aoCancelar={() => setFase({ tipo: "inicial" })}
      aoApagarMesmoAssim={() => void apagar(true)}
    />
  );
}
