/**
 * Solicitações de acesso (FFN-T10-CA-11/CA-12). Consulta e decisão exigem conexão: nada daqui
 * vai para o armazenamento do aparelho nem para a cópia offline (e-mail e nome são de terceiros).
 */
import { useCallback, useEffect, useState } from "react";

export interface Solicitacao {
  id: string;
  email: string;
  nome: string | null;
  status: string;
  criadoEm: string;
  expiraEm: string;
}

export type Decisao = { decisao: "autorizar"; papel: "adulto" | "filho" } | { decisao: "rejeitar" };

export type ResultadoLista = { ok: true; pendentes: Solicitacao[] } | { ok: false };
export type ResultadoDecisao = { ok: true } | { ok: false; mensagem: string };

const URL_LISTA = "/api/v1/acesso/solicitacoes";

const MENSAGENS = {
  decidida: "Esta solicitação já foi decidida ou venceu.",
  emailEmUso: "Este e-mail já tem acesso ao FamFinance. Rejeite o pedido ou edite o membro.",
  naoEncontrada: "Solicitação não encontrada.",
  sessao: "Sua sessão expirou. Recarregue a página e entre de novo.",
  permissao: "Você não tem permissão para decidir solicitações.",
  invalida: "Os dados da decisão são inválidos. Recarregue a página e tente de novo.",
  rede: "Sem conexão. Tente de novo quando a internet voltar.",
  generica: "Não conseguimos registrar a decisão. Tente de novo.",
} as const;

const ehSolicitacao = (valor: unknown): valor is Solicitacao => {
  if (typeof valor !== "object" || valor === null) return false;
  const s = valor as Record<string, unknown>;
  return (
    typeof s["id"] === "string" &&
    typeof s["email"] === "string" &&
    (typeof s["nome"] === "string" || s["nome"] === null) &&
    typeof s["status"] === "string" &&
    typeof s["criadoEm"] === "string" &&
    typeof s["expiraEm"] === "string"
  );
};

export async function listarPendentes(): Promise<ResultadoLista> {
  try {
    const resposta = await fetch(URL_LISTA, { redirect: "manual", cache: "no-store" });
    if (!resposta.ok) return { ok: false };
    const dados: unknown = await resposta.json();
    if (!Array.isArray(dados) || !dados.every(ehSolicitacao)) return { ok: false };
    return { ok: true, pendentes: dados.filter((s) => s.status === "pendente") };
  } catch {
    return { ok: false };
  }
}

async function codigoDoErro(resposta: Response): Promise<string | undefined> {
  try {
    const corpo = (await resposta.json()) as { codigo?: unknown };
    return typeof corpo.codigo === "string" ? corpo.codigo : undefined;
  } catch {
    return undefined;
  }
}

export async function decidirSolicitacao(id: string, decisao: Decisao): Promise<ResultadoDecisao> {
  let resposta: Response;
  try {
    resposta = await fetch(`${URL_LISTA}/${encodeURIComponent(id)}/decisao`, {
      method: "POST",
      // Com a sessão vencida, o Access redireciona para o login em outro endereço.
      redirect: "manual",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(decisao),
    });
  } catch {
    return { ok: false, mensagem: MENSAGENS.rede };
  }
  if (resposta.type === "opaqueredirect") return { ok: false, mensagem: MENSAGENS.sessao };
  if (resposta.ok) return { ok: true };
  if (resposta.status === 403) return { ok: false, mensagem: MENSAGENS.permissao };
  if (resposta.status === 400 || resposta.status === 422) {
    return { ok: false, mensagem: MENSAGENS.invalida };
  }
  if (resposta.status === 404) return { ok: false, mensagem: MENSAGENS.naoEncontrada };
  if (resposta.status === 409) {
    const emUso = (await codigoDoErro(resposta)) === "email_em_uso";
    return { ok: false, mensagem: emUso ? MENSAGENS.emailEmUso : MENSAGENS.decidida };
  }
  return { ok: false, mensagem: MENSAGENS.generica };
}

export type EstadoSolicitacoes = "carregando" | "ok" | "erro";

/** Mantém só em memória a última lista boa, para seguir visível se a rede cair. */
export function useSolicitacoes() {
  const [estado, setEstado] = useState<EstadoSolicitacoes>("carregando");
  const [pendentes, setPendentes] = useState<Solicitacao[]>([]);
  const [falhaAtualizar, setFalhaAtualizar] = useState(false);
  const [revisao, setRevisao] = useState(0);

  useEffect(() => {
    let atual = true;
    void listarPendentes().then((resultado) => {
      if (!atual) return;
      if (resultado.ok) {
        setPendentes(resultado.pendentes);
        setEstado("ok");
        setFalhaAtualizar(false);
      } else {
        // Com lista já carregada, a falha de uma atualização não apaga o que está na tela.
        setEstado((anterior) => (anterior === "ok" ? "ok" : "erro"));
        setFalhaAtualizar(true);
      }
    });
    return () => {
      atual = false;
    };
  }, [revisao]);

  const recarregar = useCallback(() => {
    setEstado((anterior) => (anterior === "erro" ? "carregando" : anterior));
    setRevisao((n) => n + 1);
  }, []);

  // Voltar a ficar online busca de novo; o listener sai junto com o componente.
  useEffect(() => {
    window.addEventListener("online", recarregar);
    return () => window.removeEventListener("online", recarregar);
  }, [recarregar]);

  /** Atualização otimista: tira da lista local a solicitação já decidida. */
  const remover = useCallback(
    (id: string) => setPendentes((lista) => lista.filter((s) => s.id !== id)),
    [],
  );
  return { estado, pendentes, falhaAtualizar, recarregar, remover };
}
