/** Conversões de data e valor dos extratos, sem float e sem regex de retrocesso. */
import { ehDataIso } from "@famfinance/core";

const SO_NUMERO = /^\d+$/;
const DECIMAL = /^\d+(\.\d{1,2})?$/;

function soDigitos(texto: string): boolean {
  return SO_NUMERO.test(texto);
}

function dataIsoOuNull(ano: string, mes: string, dia: string): string | null {
  const iso = `${ano}-${mes}-${dia}`;
  return ehDataIso(iso) ? iso : null;
}

/** `AAAAMMDD` ou `AAAAMMDDHHMMSS` com sufixo de fuso opcional (OFX e OFC). */
export function dataOfx(texto: string): string | null {
  let n = 0;
  while (n < texto.length && texto.charAt(n) >= "0" && texto.charAt(n) <= "9") n += 1;
  if (n !== 8 && n !== 14) return null;
  return dataIsoOuNull(texto.slice(0, 4), texto.slice(4, 6), texto.slice(6, 8));
}

/** `AAAAMMDD`, `AAAA-MM-DD` ou `DD/MM/AAAA` (CSV e TXT). */
export function dataCsv(bruto: string): string | null {
  const t = bruto.trim();
  if (t.length === 8 && soDigitos(t))
    return dataIsoOuNull(t.slice(0, 4), t.slice(4, 6), t.slice(6));
  if (t.length === 10 && t.charAt(4) === "-" && t.charAt(7) === "-") {
    return dataIsoOuNull(t.slice(0, 4), t.slice(5, 7), t.slice(8));
  }
  if (t.length === 10 && t.charAt(2) === "/" && t.charAt(5) === "/") {
    return dataIsoOuNull(t.slice(6), t.slice(3, 5), t.slice(0, 2));
  }
  return null;
}

/**
 * Valor decimal em centavos inteiros. Aceita sinal, vírgula ou ponto decimal e, quando os dois
 * aparecem, o último é o decimal. Mais de 2 casas decimais é recusado, nunca arredondado.
 */
export function valorEmCentavos(bruto: string): number | null {
  let t = bruto.trim();
  let sinal = 1;
  if (t.startsWith("-") || t.startsWith("+")) {
    sinal = t.startsWith("-") ? -1 : 1;
    t = t.slice(1);
  }
  const ultimaVirgula = t.lastIndexOf(",");
  const ultimoPonto = t.lastIndexOf(".");
  if (ultimaVirgula >= 0 && ultimoPonto >= 0) {
    const decimal = Math.max(ultimaVirgula, ultimoPonto);
    const milhar = decimal === ultimaVirgula ? "." : ",";
    t = `${t.slice(0, decimal).split(milhar).join("")}.${t.slice(decimal + 1)}`;
  } else {
    t = t.replace(",", ".");
  }
  if (!DECIMAL.test(t)) return null;
  const [inteiro = "0", fracao = ""] = t.split(".");
  const centavos = Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
  return Number.isSafeInteger(centavos) ? sinal * centavos + 0 : null;
}
