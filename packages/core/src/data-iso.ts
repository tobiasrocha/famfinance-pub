/** Datas de calendário `YYYY-MM-DD` (FFN-04). */
const FORMATO_SAO_PAULO = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** A família vive em São Paulo: o dia vira à meia-noite de lá, não à de UTC. */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
  return FORMATO_SAO_PAULO.format(agora);
}

export function ehDataIso(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(`${valor}T00:00:00Z`);
  // 31 de abril viraria 1º de maio: só vale se a ida e a volta coincidirem.
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(valor);
}

/** O mesmo dia alguns meses depois; se o mês não tiver o dia, o último dele. */
export function mesesDepois(data: string, meses: number): string {
  const [ano = 0, mes = 1, dia = 1] = data.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, mes + meses, 0));
  ultimo.setUTCDate(Math.min(dia, ultimo.getUTCDate()));
  return ultimo.toISOString().slice(0, 10);
}

export function somarDias(data: string, dias: number): string {
  const resultado = new Date(`${data}T00:00:00Z`);
  resultado.setUTCDate(resultado.getUTCDate() + dias);
  return resultado.toISOString().slice(0, 10);
}
