/** FFN-T04-CA-03 — dados sensíveis: conta com 4 dígitos e CPF/CNPJ descartados. */
import { MAX_DESCRICAO } from "./transacao-extrato";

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

/** Tudo que não é dígito na ponta ("PIX-529", "25-XAVIER", "$529", "'247/25!") não é do número; aparado para não quebrar a janela do CPF. Laço de índice, sem regex de cauda. */
function aparar(token: string): string {
  let ini = 0;
  let fim = token.length;
  while (ini < fim && !ehDigito(token.charAt(ini))) ini += 1;
  while (fim > ini && !ehDigito(token.charAt(fim - 1))) fim -= 1;
  return token.slice(ini, fim);
}

function soDigitosCurtos(token: string): boolean {
  return token.length >= 1 && token.length <= 4 && token.replace(SO_DIGITOS, "") === token;
}

/** Prefixo e sufixo não numéricos do token (o que `aparar` tira das pontas); vazio se não há dígito. */
function pontasSemDigito(token: string): { prefixo: string; sufixo: string } {
  const miolo = aparar(token);
  if (miolo === "") return { prefixo: "", sufixo: "" };
  const ini = token.indexOf(miolo);
  return { prefixo: token.slice(0, ini), sufixo: token.slice(ini + miolo.length) };
}

/**
 * Segunda passada: 3 ou mais grupos de até 4 dígitos separados por espaço (cartão, CPF) somando 9+.
 * O token é aparado ("CARTAO-1234" conta); o prefixo do primeiro token fica, os dígitos viram os 4 últimos.
 */
function mascararGrupos(tokens: string[]): string[] {
  const saida: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let fim = i;
    let total = 0;
    while (fim < tokens.length && soDigitosCurtos(aparar(tokens[fim] ?? ""))) {
      total += aparar(tokens[fim] ?? "").length;
      fim += 1;
    }
    if (fim - i >= 3 && total >= 9) {
      const grupo = tokens.slice(i, fim).map(aparar).join("");
      const mascarado = mascararNumero(grupo);
      const texto = pontasSemDigito(tokens[i] ?? "").prefixo + mascarado;
      if (texto !== "") saida.push(texto);
      i = fim;
    } else {
      saida.push(tokens[i] ?? "");
      i += 1;
    }
  }
  return saida;
}

/** Fim de CPF escrito "789/01"; "/" em outro formato (data) não conta, para não juntar data e valor. */
const FIM_COM_BARRA = /^\d{3}\/\d{2}$/;

/** Valor com vírgula decimal ("1.234,56"): uma vírgula seguida de 1 ou 2 dígitos no fim. */
const VALOR_DECIMAL = /^[\d.]*,\d{1,2}$/;

/** Token só de dígitos, `.`, `-` e `,` (inclui o "-" solto entre grupos) ou "789/01"; `digitos` pode ser 0. */
function contarDigitosDeDocumento(token: string): number | null {
  const aparado = aparar(token);
  // Sem dígito: só "-", "." e "," soltos (separador entre grupos) contam 0; letra ou símbolo quebram a janela.
  if (aparado === "") return /^[.\-,]*$/.test(token) ? 0 : null;
  const sem = FIM_COM_BARRA.test(aparado) ? aparado.replace("/", "") : aparado;
  let digitos = 0;
  for (const c of sem) {
    if (ehDigito(c)) digitos += 1;
    else if (c !== "." && c !== "-" && c !== ",") return null;
  }
  // Valor ("1.234,56") não é documento nem soma com a data vizinha; só o que já tem 11 ou 14 dígitos vale ("123.456.789,01").
  if (VALOR_DECIMAL.test(sem) && digitos !== 11 && digitos !== 14) return null;
  return digitos;
}

/** CPF tem no máximo 11 grupos de 1 dígito e 10 separadores; a janela nunca passa disso. */
const MAX_TOKENS_JANELA = 24;

/**
 * CPF (11) ou CNPJ (14) escrito em grupos separados por espaço e pontuação mista some inteiro,
 * mesmo com número vizinho ("55 123 456 789-01"). Toda janela de 11 ou 14 dígitos é marcada e
 * a união sai: perde-se o vizinho, nunca sobra pedaço do documento. Linear: n × MAX_TOKENS_JANELA.
 */
function removerDocumentosEmGrupos(tokens: string[]): string[] {
  const contagem = tokens.map(contarDigitosDeDocumento);
  const marcado = new Array<boolean>(tokens.length).fill(false);
  for (let i = 0; i < tokens.length; i += 1) {
    if ((contagem[i] ?? 0) <= 0) continue;
    let digitos = 0;
    for (let k = i; k < tokens.length && k - i < MAX_TOKENS_JANELA; k += 1) {
      const n = contagem[k];
      if (n === null || n === undefined) break;
      digitos += n;
      if (digitos > 14) break;
      if (n > 0 && (digitos === 11 || digitos === 14)) {
        for (let m = i; m <= k; m += 1) marcado[m] = true;
      }
    }
  }
  // Do token marcado sobra só o texto das pontas ("PIX-", "AG-", "H"), nunca dígito.
  return tokens.flatMap((token, idx) => {
    if (!marcado[idx]) return [token];
    const { prefixo, sufixo } = pontasSemDigito(token);
    // Pontuação solta ("," depois do CPF) não é texto da descrição; só ponta com letra volta.
    const texto = [prefixo, sufixo].filter((ponta) => /\p{L}/u.test(ponta)).join("");
    return texto === "" ? [] : [texto];
  });
}

/** Caracteres que escondem dígitos de um CPF parcial ("***.456.789-**", "xxx.456.789-xx", "•••"). */
const MASCARAS = "*xX•●∗";

/** CPF parcial: token de máscara, dígitos e pontuação com 5+ dígitos some inteiro. */
function removerParciaisComAsterisco(tokens: string[]): string[] {
  return tokens.filter((token) => {
    if (![...token].some((c) => MASCARAS.includes(c))) return true;
    let digitos = 0;
    for (const c of token) {
      if (ehDigito(c)) digitos += 1;
      else if (!MASCARAS.includes(c) && !PONTUACAO.includes(c)) return true;
    }
    return digitos < 5;
  });
}

/** Sem caracteres invisíveis (Cf), de controle (Cc) nem formas de largura total que escondem dígitos. */
function normalizar(texto: string): string {
  return (
    texto
      .normalize("NFKC")
      .replace(/\p{Cf}/gu, "")
      .replace(/\p{Cc}/gu, " ")
      .replace(/[\p{Pd}\u2212]/gu, "-")
      .replace(/[:_()[\]{}]/g, " ")
      // Símbolo entre dígitos (`'`, `+`, `|`, `\`, `;`, `(`, `·`…) separa os grupos de um número; fora deles, o texto fica.
      .replace(/(?<=\d)\s*[^\p{L}\p{N}\s.,\-/*•●∗]+\s*(?=\d)/gu, " ")
      // `x` e `X` colados nos dígitos são máscara de CPF parcial, não palavra.
      .replace(/(?![xX])(\p{L})(?=[\d*])/gu, "$1 ")
  );
}

/** Varredura única, linear: troca cada trecho numérico (dígitos, `.`, `-`, `/`) conforme o tamanho. */
export function limparDescricao(bruto: string): string {
  const texto = removerDocumentosEmGrupos(
    removerParciaisComAsterisco(normalizar(bruto).split(/\s+/).filter(Boolean)),
  ).join(" ");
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
  const limpo = mascararGrupos(saida.split(/\s+/).filter(Boolean)).join(" ");
  return Array.from(limpo).slice(0, MAX_DESCRICAO).join("");
}
