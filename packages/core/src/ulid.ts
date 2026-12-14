/** ULID (FFN-04): 10 caracteres de tempo + 16 aleatórios, em base32 de Crockford. */
const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function gerarUlid(agora: number = Date.now()): string {
  let tempo = "";
  for (let i = 0, resto = agora; i < 10; i++, resto = Math.floor(resto / 32)) {
    tempo = ALFABETO.charAt(resto % 32) + tempo;
  }
  const aleatorios = crypto.getRandomValues(new Uint8Array(16));
  return tempo + Array.from(aleatorios, (byte) => ALFABETO.charAt(byte % 32)).join("");
}

export const ehUlid = (valor: string): boolean => /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(valor);
