/** FFN-T06-CA-25 — um envio por vez: o último valor confirmado é o último a chegar. */
export function criarFilaDeEnvio<T, R>(enviar: (valor: T) => Promise<R>): (valor: T) => Promise<R> {
  let anterior: Promise<unknown> = Promise.resolve();
  return (valor) => {
    const envio = anterior.then(() => enviar(valor));
    // A falha de um envio não trava os seguintes.
    anterior = envio.catch(() => undefined);
    return envio;
  };
}
