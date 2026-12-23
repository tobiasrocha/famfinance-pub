/** FFN-T04-CA-07 e CA-09 — leitor de CSV e do TXT da Caixa (campos entre aspas, `;` ou `,`). */
import { dataCsv, valorEmCentavos } from "./converter";
import { finalDaConta, limparDescricao, mascararIdentificador } from "./mascarar";
import {
  ERRO_DESCRICAO_LONGA,
  ERRO_LAYOUT,
  ERRO_MUITOS_LANCAMENTOS,
  MAX_DESCRICAO_ENTRADA,
  MAX_ERROS,
  MAX_LINHA_CSV,
  MAX_TRANSACOES,
  type ErroDeLinha,
  type ResultadoLeitura,
  type TransacaoExtrato,
} from "./transacao-extrato";

const APELIDOS = {
  data: ["data", "data_mov"],
  historico: ["historico", "descricao"],
  valor: ["valor"],
  sentido: ["deb_cred"],
  documento: ["nr_doc", "documento"],
  conta: ["conta"],
} as const;

type Coluna = keyof typeof APELIDOS;
type Indices = Partial<Record<Coluna, number>>;

function normalizar(campo: string): string {
  return campo.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

/** Divide uma linha respeitando aspas; `""` dentro de aspas é uma aspa literal. */
function dividir(linha: string, separador: string): string[] {
  const campos: string[] = [];
  let campo = "";
  let entreAspas = false;
  for (let i = 0; i < linha.length; i += 1) {
    const c = linha.charAt(i);
    if (entreAspas) {
      if (c !== '"') campo += c;
      else if (linha.charAt(i + 1) === '"') {
        campo += '"';
        i += 1;
      } else entreAspas = false;
    } else if (c === '"') entreAspas = true;
    else if (c === separador) {
      campos.push(campo);
      campo = "";
    } else campo += c;
  }
  campos.push(campo);
  return campos;
}

function contar(linha: string, c: string): number {
  let n = 0;
  for (let i = 0; i < linha.length; i += 1) if (linha.charAt(i) === c) n += 1;
  return n;
}

function indicesDoCabecalho(campos: string[]): Indices | null {
  const nomes = campos.map(normalizar);
  const indices: Indices = {};
  for (const coluna of Object.keys(APELIDOS) as Coluna[]) {
    const achado = nomes.findIndex((n) => (APELIDOS[coluna] as readonly string[]).includes(n));
    if (achado >= 0) indices[coluna] = achado;
  }
  const { data, historico, valor } = indices;
  return data === undefined || historico === undefined || valor === undefined ? null : indices;
}

function celula(campos: string[], indice: number | undefined): string {
  return indice === undefined ? "" : (campos[indice] ?? "").trim();
}

function valorComSentido(campos: string[], indices: Indices): number | null {
  const valor = valorEmCentavos(celula(campos, indices.valor));
  if (valor === null) return null;
  if (indices.sentido === undefined) return valor;
  // Com a coluna de sentido, o valor vem sem sinal: sinal junto de C ou D é ambíguo e recusado.
  const sentido = celula(campos, indices.sentido).toUpperCase();
  if (valor < 0 || (sentido !== "C" && sentido !== "D")) return null;
  return sentido === "C" ? valor : -valor + 0;
}

function converterLinha(
  campos: string[],
  indices: Indices,
  numero: number,
  erros: ErroDeLinha[],
): TransacaoExtrato | null {
  const historico = celula(campos, indices.historico);
  if (historico.length > MAX_DESCRICAO_ENTRADA) {
    erros.push({ linha: numero, motivo: ERRO_DESCRICAO_LONGA });
    return null;
  }
  const data = dataCsv(celula(campos, indices.data));
  const valor = valorComSentido(campos, indices);
  if (data === null) erros.push({ linha: numero, motivo: "Data inválida." });
  if (valor === null) erros.push({ linha: numero, motivo: "Valor ou sentido inválido." });
  if (data === null || valor === null) return null;
  const documento = celula(campos, indices.documento);
  return {
    data,
    valorCentavos: valor,
    descricao: limparDescricao(historico),
    documento: documento === "" ? null : mascararIdentificador(documento),
    idBanco: null,
  };
}

const recusa = (linha: number, motivo: string): ResultadoLeitura => ({
  ok: false,
  erros: [{ linha, motivo }],
});

/** Linhas não vazias com o número (1 em diante), sem criar um vetor: `split("\n")` de 10 MiB de `\n` gera 10 milhões de strings. */
function* linhasDe(texto: string): Generator<{ numero: number; texto: string }> {
  let inicio = 0;
  let numero = 1;
  while (inicio <= texto.length) {
    const quebra = texto.indexOf("\n", inicio);
    const fim = quebra < 0 ? texto.length : quebra;
    if (fim === inicio) {
      inicio = fim + 1;
      numero += 1;
      continue;
    }
    const linha = texto.slice(inicio, fim).replace(/\r$/, "");
    if (linha.trim() !== "") yield { numero, texto: linha };
    inicio = fim + 1;
    numero += 1;
  }
}

export function lerCsv(texto: string): ResultadoLeitura {
  const linhas = linhasDe(texto);
  const primeira = linhas.next();
  if (primeira.done) return recusa(0, ERRO_LAYOUT);

  const { numero: numeroCabecalho, texto: cabecalho } = primeira.value;
  if (cabecalho.length > MAX_LINHA_CSV) return recusa(numeroCabecalho, ERRO_LAYOUT);
  const separador = contar(cabecalho, ";") >= contar(cabecalho, ",") ? ";" : ",";
  const indices = indicesDoCabecalho(dividir(cabecalho, separador));
  if (indices === null) return recusa(numeroCabecalho, ERRO_LAYOUT);

  const erros: ErroDeLinha[] = [];
  const transacoes: TransacaoExtrato[] = [];
  let conta: string | null = null;
  const colunas = dividir(cabecalho, separador).length;

  for (const { numero, texto: bruta } of linhas) {
    if (erros.length >= MAX_ERROS) break;
    if (bruta.length > MAX_LINHA_CSV) {
      erros.push({ linha: numero, motivo: ERRO_DESCRICAO_LONGA });
      continue;
    }
    const campos = dividir(bruta, separador);
    if (campos.length !== colunas) {
      erros.push({ linha: numero, motivo: "Número de colunas diferente do cabeçalho." });
      continue;
    }
    if (celula(campos, indices.historico).toUpperCase() === "SALDO DIA") continue;
    conta ??= finalDaConta(celula(campos, indices.conta));
    const t = converterLinha(campos, indices, numero, erros);
    if (t) transacoes.push(t);
    if (transacoes.length > MAX_TRANSACOES) return recusa(0, ERRO_MUITOS_LANCAMENTOS);
  }

  if (erros.length > 0) return { ok: false, erros };
  if (transacoes.length === 0) return recusa(0, ERRO_LAYOUT);
  return { ok: true, extrato: { finalConta: conta, transacoes } };
}
