/** FFN-T06-CA-25 — um envio por vez, na ordem das confirmações (FFN-B-060). */
import { describe, expect, it } from "vitest";

import { criarFilaDeEnvio } from "../src/rotas/orcamento/fila-de-envio";

function envioControlado() {
  const chamadas: { valor: number; responder: (r: string) => void; falhar: () => void }[] = [];
  const enviar = (valor: number) =>
    new Promise<string>((resolver, rejeitar) => {
      chamadas.push({ valor, responder: resolver, falhar: () => rejeitar(new Error("rede")) });
    });
  return { chamadas, enviar };
}

/** Uma macrotarefa: a cadeia de promessas anda inteira antes dela. */
const assentar = () => new Promise((resolver) => setTimeout(resolver));

describe("fila de envio", () => {
  it("FFN-T06-CA-25: o segundo envio só sai depois da resposta do primeiro", async () => {
    const { chamadas, enviar } = envioControlado();
    const fila = criarFilaDeEnvio(enviar);

    const primeiro = fila(100);
    const segundo = fila(200);
    await assentar();
    expect(chamadas.map((c) => c.valor)).toEqual([100]);

    chamadas[0]?.responder("a");
    await assentar();
    expect(chamadas.map((c) => c.valor)).toEqual([100, 200]);

    chamadas[1]?.responder("b");
    expect(await Promise.all([primeiro, segundo])).toEqual(["a", "b"]);
  });

  it("FFN-T06-CA-25: um envio que falha não trava os seguintes", async () => {
    const { chamadas, enviar } = envioControlado();
    const fila = criarFilaDeEnvio(enviar);

    const primeiro = expect(fila(100)).rejects.toThrow("rede");
    const segundo = fila(200);
    await assentar();
    chamadas[0]?.falhar();
    await assentar();
    chamadas[1]?.responder("b");

    await primeiro;
    expect(await segundo).toBe("b");
  });
});
