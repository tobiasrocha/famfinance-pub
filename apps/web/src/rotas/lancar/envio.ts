/**
 * FFN-T02 / FFN-ADR-012 — fila das despesas rápidas. Cada uma é gravada no aparelho antes
 * de qualquer rede e segue por `/api/v1/sync` depois do prazo do "Desfazer".
 */
import { useSyncExternalStore } from "react";

import { apagar, gravar, listar } from "../../offline/armazenamento";

export const PRAZO_DESFAZER_MS = 5000;
/** O D1 aceita 50 consultas por requisição no plano gratuito (T-003.10). */
const POR_ENVIO = 10;
const ESPERA_MAXIMA_MS = 5 * 60_000;

export interface Despesa {
  clientId: string;
  criadoEm: string;
  payload: {
    tipo: "despesa";
    contaId: string;
    categoriaId: string;
    descricao?: string;
    valorCentavos: number;
    vencimento: string;
    pagoEm: string;
  };
}

/** Como a despesa fica guardada: só quem a lançou a envia. */
interface Guardada {
  usuarioId: string;
  despesa: Despesa;
  recusada: boolean;
}

interface Fila {
  /** No prazo do "Desfazer". */
  esperando: Despesa[];
  /** Prontas para enviar. */
  pendentes: Despesa[];
  /** O servidor não aceitou: ficam até a pessoa ajustar ou descartar. */
  recusadas: Despesa[];
  /** Por que o último envio parou. */
  parada: "falha" | "sessao" | null;
  /** Quantas o servidor já recebeu: as listas abertas buscam de novo. */
  enviadas: number;
  desfeita: boolean;
}

const VAZIA: Fila = {
  esperando: [],
  pendentes: [],
  recusadas: [],
  parada: null,
  enviadas: 0,
  desfeita: false,
};

let fila = VAZIA;
let dono: string | undefined;
let enviando = false;
/** Durante a limpeza do aparelho: nada é gravado nem enviado. */
let pausada = false;
/** Sobe a cada pausa: o envio em voo que a viu mudar descarta a resposta. */
let geracao = 0;
let envioAtual: Promise<void> = Promise.resolve();
/** Pediram um envio enquanto outro corria. */
let pedidoDeNovo = false;
let tentativas = 0;
let repeticao: number | undefined;
const ouvintes = new Set<() => void>();
const prazos = new Map<string, number>();
const antesDoAjuste = new Map<string, Despesa>();

function mudar(parte: Partial<Fila>) {
  fila = { ...fila, ...parte };
  ouvintes.forEach((avisar) => avisar());
}

export function useFila(): Fila {
  return useSyncExternalStore(
    (avisar) => {
      ouvintes.add(avisar);
      return () => ouvintes.delete(avisar);
    },
    () => fila,
  );
}

function guardar(despesa: Despesa, recusada = false) {
  if (dono === undefined || pausada) return;
  const registro: Guardada = { usuarioId: dono, despesa, recusada };
  void gravar("fila", despesa.clientId, registro);
}

const sem = (lista: Despesa[], clientId: string) => lista.filter((d) => d.clientId !== clientId);

function repetirDepois() {
  repeticao = window.setTimeout(
    () => void enviar(),
    Math.min(PRAZO_DESFAZER_MS * 2 ** tentativas++, ESPERA_MAXIMA_MS),
  );
}

async function enviarBloco(bloco: Despesa[]): Promise<"ok" | "falha" | "sessao" | "cancelado"> {
  const daGeracao = geracao;
  const resposta = await fetch("/api/v1/sync", {
    method: "POST",
    // O envio termina mesmo que a pessoa feche o app.
    keepalive: true,
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      bloco.map(({ clientId, criadoEm, payload }) => ({
        clientId,
        tipo: "lancamento.criar",
        criadoEm,
        payload,
      })),
    ),
  }).catch(() => undefined);

  if (daGeracao !== geracao) return "cancelado";
  if (resposta?.type === "opaqueredirect" || resposta?.status === 401) return "sessao";
  if (!resposta?.ok) return "falha";
  const resultados = (await resposta.json().catch(() => undefined)) as
    { clientId: string; resultado: string }[] | undefined;
  if (daGeracao !== geracao) return "cancelado";
  if (!resultados?.length) return "falha";

  const porId = new Map(resultados.map((r) => [r.clientId, r.resultado]));
  const respondidas = bloco.filter((d) => porId.has(d.clientId));
  if (respondidas.length === 0) return "falha";
  const recusadas = respondidas.filter((d) => porId.get(d.clientId) === "rejeitada");
  for (const despesa of respondidas) {
    if (recusadas.includes(despesa)) guardar(despesa, true);
    else void apagar("fila", despesa.clientId);
  }
  mudar({
    pendentes: fila.pendentes.filter((d) => !porId.has(d.clientId)),
    recusadas: [...fila.recusadas, ...recusadas],
    enviadas: fila.enviadas + respondidas.length - recusadas.length,
    parada: null,
  });
  return "ok";
}

/** Um envio por vez; o que entrar durante ele sai na volta seguinte. */
function enviar(): Promise<void> {
  if (pausada) return envioAtual;
  if (enviando) {
    pedidoDeNovo = true;
    return envioAtual;
  }
  enviando = true;
  envioAtual = enviarEmLaco();
  return envioAtual;
}

async function enviarEmLaco() {
  window.clearTimeout(repeticao);
  while (!pausada && fila.pendentes.length > 0) {
    pedidoDeNovo = false;
    const fim = await enviarBloco(fila.pendentes.slice(0, POR_ENVIO));
    if (fim === "ok" || fim === "cancelado") {
      tentativas = 0;
      continue;
    }
    // A internet pode ter voltado enquanto este envio falhava.
    if (fim === "falha" && pedidoDeNovo) continue;
    mudar({ parada: fim });
    if (fim === "falha") repetirDepois();
    break;
  }
  enviando = false;
}

/** Ao abrir o app: o que ficou no aparelho volta para a fila e é enviado. */
export async function abrirFila(usuarioId: string) {
  if (dono !== undefined && dono !== usuarioId) mudar(VAZIA);
  dono = usuarioId;
  const daGeracao = geracao;
  const guardadas = await listar<Guardada>("fila");
  // Uma limpeza começou durante a leitura: o que foi lido pode já ter sido apagado.
  if (daGeracao !== geracao || pausada) return;
  const naMemoria = new Set(
    [...fila.esperando, ...fila.pendentes, ...fila.recusadas].map((d) => d.clientId),
  );
  const novas = guardadas.filter(
    (g) => g.usuarioId === usuarioId && !naMemoria.has(g.despesa.clientId),
  );
  mudar({
    pendentes: [...fila.pendentes, ...novas.filter((g) => !g.recusada).map((g) => g.despesa)],
    recusadas: [...fila.recusadas, ...novas.filter((g) => g.recusada).map((g) => g.despesa)],
  });
  void enviar();
}

function retirar(clientId: string): Despesa | undefined {
  window.clearTimeout(prazos.get(clientId));
  prazos.delete(clientId);
  const despesa = fila.esperando.find((d) => d.clientId === clientId);
  if (despesa) mudar({ esperando: sem(fila.esperando, clientId) });
  return despesa;
}

function liberar(clientId: string) {
  const despesa = retirar(clientId);
  if (!despesa) return;
  mudar({ pendentes: [...fila.pendentes, despesa] });
  void enviar();
}

export function agendar(despesa: Despesa) {
  const { clientId } = despesa;
  const recusada = fila.recusadas.find((d) => d.clientId === clientId);
  if (recusada) antesDoAjuste.set(clientId, recusada);
  mudar({
    esperando: [...fila.esperando, despesa],
    recusadas: sem(fila.recusadas, clientId),
    desfeita: false,
  });
  guardar(despesa);
  prazos.set(
    clientId,
    window.setTimeout(() => liberar(clientId), PRAZO_DESFAZER_MS),
  );
}

export function desfazer(clientId: string) {
  if (!retirar(clientId)) return;
  mudar({ desfeita: true });
  // Desfazer um ajuste devolve a despesa recusada, sem perdê-la.
  const anterior = antesDoAjuste.get(clientId);
  if (!anterior) return void apagar("fila", clientId);
  mudar({ recusadas: [...fila.recusadas, anterior] });
  guardar(anterior, true);
}

export function descartar(clientId: string) {
  mudar({ recusadas: sem(fila.recusadas, clientId) });
  void apagar("fila", clientId);
}

/** Tudo o que ainda não chegou ao servidor, inclusive o que ele recusou. */
export const contarNaoEnviadas = () =>
  fila.esperando.length + fila.pendentes.length + fila.recusadas.length;

/** Envia já o que está no prazo do "Desfazer" e espera o envio em curso terminar. */
export async function enviarFila() {
  fila.esperando.forEach((d) => liberar(d.clientId));
  await enviar();
}

/**
 * Primeiro passo da limpeza, síncrono (antes de qualquer await): cancela prazos e repetições,
 * bloqueia gravação e envio e invalida o envio em voo, que não pode ressuscitar o que se apaga.
 */
export function pausarFila() {
  pausada = true;
  geracao++;
  prazos.forEach((prazo) => window.clearTimeout(prazo));
  prazos.clear();
  window.clearTimeout(repeticao);
}

/** Esquece a fila da memória (o IndexedDB é apagado por quem chama). O `dono` fica: quem segue logado continua gravando. */
export function zerarFila() {
  antesDoAjuste.clear();
  tentativas = 0;
  mudar(VAZIA);
}

export function retomarFila() {
  pausada = false;
}

export function tentarDeNovo() {
  tentativas = 0;
  void enviar();
}

window.addEventListener("online", tentarDeNovo);
document.addEventListener("visibilitychange", () => {
  // No celular, esconder o app pode ser a última chance de enviar.
  if (document.visibilityState === "hidden") fila.esperando.forEach((d) => liberar(d.clientId));
  else tentarDeNovo();
});
