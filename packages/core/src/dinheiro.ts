/** Dinheiro é sempre um inteiro em centavos, em BRL (FFN-04). */
const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const ehCentavos = (valor: number): boolean => Number.isSafeInteger(valor);

export const formatarReais = (centavos: number): string => REAIS.format(centavos / 100);

/**
 * Lê o que a pessoa digitou ("1.234,56", "45,9", "R$ -30"). Devolve `undefined` se não
 * for claramente um valor em reais: "45.90" é recusado para não virar outra quantia.
 */
export function lerCentavos(texto: string): number | undefined {
  const limpo = texto.replace(/\s|R\$/g, "");
  const partes = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo);
  if (!partes) return undefined;
  const [, sinal, inteiros = "", decimais = ""] = partes;
  const centavos = Number(inteiros.replace(/\./g, "")) * 100 + Number(decimais.padEnd(2, "0"));
  if (!ehCentavos(centavos)) return undefined;
  return sinal && centavos !== 0 ? -centavos : centavos;
}
