/** FFN-T04-CA-06 e CA-08 — leitor de OFX (SGML) e OFC, em uma varredura linear. */
import { dataOfx, valorEmCentavos } from "./converter";
import { finalDaConta, limparDescricao, mascararIdentificador } from "./mascarar";
import {
  ERRO_DESCRICAO_LONGA,
  ERRO_ID_LONGO,
  ERRO_LAYOUT,
  ERRO_MUITOS_LANCAMENTOS,
  MAX_DESCRICAO_ENTRADA,
  MAX_ERROS,
  MAX_ID_BANCO,
  MAX_TRANSACOES,
  type ErroDeLinha,
  type ResultadoLeitura,
  type TransacaoExtrato,
} from "./transacao-extrato";

/** Nome de tag maior que isso é texto solto, o que evita varrer o arquivo a cada `<`. */
const TAMANHO_MAX_TAG = 40;

interface Marca {
  nome: string;
  fecha: boolean;
  fim: number;
}

function lerMarca(texto: string, inicio: number): Marca | null {
  const limite = Math.min(texto.length, inicio + TAMANHO_MAX_TAG);
  for (let i = inicio + 1; i < limite; i += 1) {
    if (texto.charAt(i) !== ">") continue;
    const dentro = texto
      .slice(inicio + 1, i)
      .trim()
      .toUpperCase();
    const fecha = dentro.startsWith("/");
    return { nome: fecha ? dentro.slice(1) : dentro, fecha, fim: i + 1 };
  }
  return null;
}

/** Só estas tags são lidas; guardar as demais deixaria um arquivo de tags distintas inflar a memória. */
const CAMPOS_USADOS = new Set([
  "DTPOSTED",
  "TRNAMT",
  "MEMO",
  "NAME",
  "CHECKNUM",
  "CHKNUM",
  "FITID",
]);

class Lancamento {
  campos = new Map<string, string>();
  constructor(readonly linha: number) {}
}

function converter(l: Lancamento, erros: ErroDeLinha[]): TransacaoExtrato | null {
  const data = dataOfx(l.campos.get("DTPOSTED") ?? "");
  const valor = valorEmCentavos(l.campos.get("TRNAMT") ?? "");
  if (data === null) erros.push({ linha: l.linha, motivo: "Data do lançamento inválida." });
  if (valor === null) erros.push({ linha: l.linha, motivo: "Valor do lançamento inválido." });
  const memo = l.campos.get("MEMO") || l.campos.get("NAME") || "";
  if (memo.length > MAX_DESCRICAO_ENTRADA) {
    erros.push({ linha: l.linha, motivo: ERRO_DESCRICAO_LONGA });
    return null;
  }
  const fitid = l.campos.get("FITID") ?? "";
  if (fitid.length > MAX_ID_BANCO) {
    erros.push({ linha: l.linha, motivo: ERRO_ID_LONGO });
    return null;
  }
  if (data === null || valor === null) return null;
  const documento = l.campos.get("CHECKNUM") ?? l.campos.get("CHKNUM") ?? "";
  return {
    data,
    valorCentavos: valor,
    descricao: limparDescricao(memo),
    documento: documento === "" ? null : mascararIdentificador(documento),
    idBanco: mascararIdentificador(limparDescricao(fitid).replace(/\s+/g, "")),
  };
}

export function lerOfxOfc(texto: string): ResultadoLeitura {
  const erros: ErroDeLinha[] = [];
  const transacoes: TransacaoExtrato[] = [];
  let atual: Lancamento | null = null;
  let conta: string | null = null;
  let linha = 1;
  let ultimaPos = 0;

  const fechar = () => {
    if (atual === null) return;
    const t = converter(atual, erros);
    if (t) transacoes.push(t);
    atual = null;
  };

  let i = texto.indexOf("<");
  while (i >= 0 && erros.length < MAX_ERROS && transacoes.length <= MAX_TRANSACOES) {
    for (let k = ultimaPos; k < i; k += 1) if (texto.charCodeAt(k) === 10) linha += 1;
    ultimaPos = i;
    const marca = lerMarca(texto, i);
    if (marca === null) {
      i = texto.indexOf("<", i + 1);
      continue;
    }
    const proximo = texto.indexOf("<", marca.fim);
    const fimValor = proximo < 0 ? texto.length : proximo;
    if (marca.nome === "STMTTRN") {
      fechar();
      if (!marca.fecha) atual = new Lancamento(linha);
    } else if (!marca.fecha) {
      if (atual !== null && CAMPOS_USADOS.has(marca.nome) && !atual.campos.has(marca.nome)) {
        atual.campos.set(marca.nome, texto.slice(marca.fim, fimValor).trim());
      }
      if (marca.nome === "ACCTID" && conta === null) {
        conta = finalDaConta(texto.slice(marca.fim, fimValor).trim());
      }
    }
    i = proximo;
  }
  fechar();

  if (transacoes.length > MAX_TRANSACOES) {
    return { ok: false, erros: [{ linha: 0, motivo: ERRO_MUITOS_LANCAMENTOS }] };
  }
  if (erros.length > 0) return { ok: false, erros };
  if (transacoes.length === 0) return { ok: false, erros: [{ linha: 0, motivo: ERRO_LAYOUT }] };
  return { ok: true, extrato: { finalConta: conta, transacoes } };
}
