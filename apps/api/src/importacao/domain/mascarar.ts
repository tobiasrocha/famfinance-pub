/** FFN-T04-CA-03 — dados sensíveis: conta com 4 dígitos e CPF/CNPJ descartados. */
const SO_DIGITOS = /\D/g;

export function finalDaConta(numero: string): string | null {
  const digitos = numero.replace(SO_DIGITOS, "");
  return digitos.length >= 4 ? digitos.slice(-4) : null;
}

function ehParteDeNumero(c: string): boolean {
  return (c >= "0" && c <= "9") || c === "." || c === "-" || c === "/";
}

function mascararNumero(trecho: string): string {
  const digitos = trecho.replace(SO_DIGITOS, "");
  if (digitos.length === 11 || digitos.length === 14) return "";
  return digitos.length >= 9 ? digitos.slice(-4) : trecho;
}

/** Campos que não são texto livre (documento, id do banco): 11 ou 14 dígitos somem. */
export function mascararIdentificador(valor: string): string | null {
  const mascarado = mascararNumero(valor);
  return mascarado === "" ? null : mascarado;
}

const PONTUACAO = ".-/";

function ehDigito(c: string): boolean {
  return c >= "0" && c <= "9";
}

/** Fim do trecho numérico a partir de `inicio`, atravessando " - ", " . " e " / " entre dígitos. */
function fimDoTrecho(texto: string, inicio: number): number {
  let fim = inicio;
  for (;;) {
    while (fim < texto.length && ehParteDeNumero(texto.charAt(fim))) fim += 1;
    const separado =
      texto.charAt(fim) === " " &&
      PONTUACAO.includes(texto.charAt(fim + 1)) &&
      texto.charAt(fim + 2) === " ";
    if (!separado || !ehDigito(texto.charAt(fim - 1)) || !ehDigito(texto.charAt(fim + 3))) {
      return fim;
    }
    fim += 3;
  }
}

function soDigitosCurtos(token: string): boolean {
  return token.length >= 1 && token.length <= 4 && token.replace(SO_DIGITOS, "") === token;
}

/** Segunda passada: 3 ou mais grupos de até 4 dígitos separados por espaço (cartão, CPF) somando 9+. */
function mascararGrupos(tokens: string[]): string[] {
  const saida: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let fim = i;
    let total = 0;
    while (fim < tokens.length && soDigitosCurtos(tokens[fim] ?? "")) {
      total += (tokens[fim] ?? "").length;
      fim += 1;
    }
    if (fim - i >= 3 && total >= 9) {
      const mascarado = mascararNumero(tokens.slice(i, fim).join(""));
      if (mascarado !== "") saida.push(mascarado);
      i = fim;
    } else {
      saida.push(tokens[i] ?? "");
      i += 1;
    }
  }
  return saida;
}

/** Varredura única, linear: troca cada trecho numérico (dígitos, `.`, `-`, `/`) conforme o tamanho. */
export function limparDescricao(texto: string): string {
  let saida = "";
  let i = 0;
  while (i < texto.length) {
    const c = texto.charAt(i);
    if (!ehParteDeNumero(c)) {
      saida += c;
      i += 1;
      continue;
    }
    const fim = fimDoTrecho(texto, i);
    saida += mascararNumero(texto.slice(i, fim));
    i = fim;
  }
  return mascararGrupos(saida.split(/\s+/).filter(Boolean)).join(" ");
}
