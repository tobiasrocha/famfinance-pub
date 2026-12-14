/**
 * FFN-T13-CA-01/CA-03 — envia o pedido de acesso de quem ainda não é membro. O e-mail vem do
 * login na borda; o corpo é `{}` em JSON (barreira de CSRF). Nada daqui fica no aparelho.
 */
import type { SolicitacaoDoEu } from "../../api";
import { ATRASO_AVISO_MS, AVISO_SEM_ARMAZENAMENTO, type Limpeza } from "../../offline/armazenamento";

const URL_PEDIDO = "/api/v1/acesso/solicitacoes";
const UM_DIA_MS = 24 * 60 * 60 * 1000;

/** No fuso do aparelho; `fuso` fixo serve para comparar textos exatos. */
export const formatarData = (iso: string, fuso?: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    ...(fuso === undefined ? {} : { timeZone: fuso }),
  });

export const MENSAGENS_PEDIDO = {
  enviado:
    "Pedido enviado. O administrador da família vai analisar; volte aqui para ver se foi autorizado.",
  jaPendente: "Você já tem um pedido aguardando autorização.",
  espera24h: (quando: string) =>
    `Só é possível pedir de novo 24 horas depois do último pedido. Tente a partir de ${quando}.`,
  limiteFamilia:
    "Há muitos pedidos aguardando o administrador da família. Tente de novo mais tarde.",
  semFamilia: "O FamFinance ainda não foi configurado. Fale com quem administra a família.",
  sessao: "Sua sessão expirou. Recarregue a página para entrar de novo.",
  rede: "Sem conexão. Verifique a internet e tente de novo.",
  generica: "Não conseguimos enviar o pedido agora.",
  limpeza: "Não foi possível apagar os dados deste aparelho. Tente sair de novo.",
} as const;

/** FFN-T13-CA-06: os dados do aparelho saem antes da sessão; se não saírem, a sessão fica. */
export async function sairApagando(
  limpar: () => Promise<Limpeza>,
  encerrar: () => void,
  avisar: (texto: string) => void,
  atrasoMs = ATRASO_AVISO_MS,
): Promise<ErroPedido | null> {
  const limpeza = await limpar();
  if (limpeza === "falhou") return { mensagem: MENSAGENS_PEDIDO.limpeza, repetir: false };
  // Banco que não abre: não há o que apagar; avisa, deixa ler e segue para encerrar a sessão.
  if (limpeza === "indisponivel") {
    avisar(AVISO_SEM_ARMAZENAMENTO);
    await new Promise((resolver) => setTimeout(resolver, atrasoMs));
  }
  encerrar();
  return null;
}

export interface ErroPedido {
  mensagem: string;
  /** Vale oferecer "Tentar de novo" (falha passageira). */
  repetir: boolean;
  /** Sessão vencida: oferecer "Entrar de novo" (recarregar passa pelo login do Access). */
  reentrar?: boolean;
}

const STATUS_VALIDOS = new Set<unknown>(["pendente", "rejeitada", "expirada"]);
const ehDataIso = (valor: unknown): valor is string =>
  typeof valor === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor) &&
  !Number.isNaN(Date.parse(valor));

/** A `solicitacao` do /eu só vale com status conhecido e datas ISO; senão, é "sem pedido". */
export function solicitacaoValida(valor: unknown): SolicitacaoDoEu | undefined {
  if (typeof valor !== "object" || valor === null) return undefined;
  const s = valor as Record<string, unknown>;
  const { status, criadoEm, expiraEm } = s;
  if (!STATUS_VALIDOS.has(status) || !ehDataIso(criadoEm) || !ehDataIso(expiraEm)) {
    return undefined;
  }
  return { status: status as SolicitacaoDoEu["status"], criadoEm, expiraEm };
}

/** Depois de um pedido, outro só 24 h após a criação dele (regra do servidor). */
export const liberaEm = (solicitacao: SolicitacaoDoEu) =>
  new Date(new Date(solicitacao.criadoEm).getTime() + UM_DIA_MS);

export type ResultadoPedido =
  | { ok: true; solicitacao: SolicitacaoDoEu }
  /** O status mudou no servidor (pendente já existente, já é membro): consultar de novo. */
  | { ok: false; motivo: "consultar"; aviso?: string }
  | { ok: false; motivo: "erro"; erro: ErroPedido };

const erro = (mensagem: string, repetir: boolean): ResultadoPedido => ({
  ok: false,
  motivo: "erro",
  erro: { mensagem, repetir },
});

async function codigoDoErro(resposta: Response): Promise<string | undefined> {
  try {
    const corpo = (await resposta.json()) as { codigo?: unknown };
    return typeof corpo.codigo === "string" ? corpo.codigo : undefined;
  } catch {
    return undefined;
  }
}

/**
 * O 429 não diz qual limite valeu: com pedido nas últimas 24 h, é a espera por e-mail;
 * sem ele, só pode ser o teto de pendentes da família.
 */
function limite(ultimo: SolicitacaoDoEu | undefined, agora: Date): ResultadoPedido {
  const libera = ultimo ? liberaEm(ultimo) : undefined;
  return libera !== undefined && libera > agora
    ? erro(MENSAGENS_PEDIDO.espera24h(formatarData(libera.toISOString())), false)
    : erro(MENSAGENS_PEDIDO.limiteFamilia, false);
}

async function lerPedido(resposta: Response): Promise<ResultadoPedido> {
  const dados = solicitacaoValida(await resposta.json().catch(() => undefined));
  // Criado (201), mas o corpo não serve: a nova consulta mostra o status certo.
  return dados?.status === "pendente"
    ? { ok: true, solicitacao: dados }
    : { ok: false, motivo: "consultar", aviso: MENSAGENS_PEDIDO.enviado };
}

export async function solicitarAcesso(
  ultimo: SolicitacaoDoEu | undefined,
  agora: Date,
): Promise<ResultadoPedido> {
  let resposta: Response;
  try {
    resposta = await fetch(URL_PEDIDO, {
      method: "POST",
      // Com a sessão vencida, o Access redireciona para o login em outro endereço.
      redirect: "manual",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
  } catch {
    return erro(MENSAGENS_PEDIDO.rede, true);
  }
  if (resposta.type === "opaqueredirect" || resposta.status === 401) {
    return {
      ok: false,
      motivo: "erro",
      erro: { mensagem: MENSAGENS_PEDIDO.sessao, repetir: false, reentrar: true },
    };
  }
  if (resposta.ok) return lerPedido(resposta);
  if (resposta.status === 403) return { ok: false, motivo: "consultar" };
  if (resposta.status === 409 && (await codigoDoErro(resposta)) === "pedido_pendente") {
    return { ok: false, motivo: "consultar", aviso: MENSAGENS_PEDIDO.jaPendente };
  }
  if (resposta.status === 429) return limite(ultimo, agora);
  if (resposta.status === 422) return erro(MENSAGENS_PEDIDO.semFamilia, false);
  return erro(MENSAGENS_PEDIDO.generica, true);
}
