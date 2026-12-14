/**
 * FFN-ADR-009 — o que fica no aparelho (IndexedDB): a fila de despesas e a cópia das
 * últimas leituras. Se o navegador não deixar gravar, o app segue só com a memória.
 */
type Loja = "copias" | "fila";

let banco: Promise<IDBDatabase> | undefined;

function abrir(): Promise<IDBDatabase> {
  if (banco) return banco;
  const aberto = new Promise<IDBDatabase>((resolver, rejeitar) => {
    const pedido = indexedDB.open("famfinance", 1);
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore("copias");
      pedido.result.createObjectStore("fila");
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rejeitar(new Error("indexeddb"));
  });
  banco = aberto;
  // Não guarda a recusa: a próxima chamada tenta abrir de novo.
  aberto.catch(() => {
    if (banco === aberto) banco = undefined;
  });
  return aberto;
}

// Só o resultado interessa; `IDBRequest<T>` não se converte em `IDBRequest<unknown>`.
type Fazer = (objetos: IDBObjectStore) => { readonly result: unknown };

async function executar(loja: Loja, modo: IDBTransactionMode, fazer: Fazer): Promise<unknown> {
  const db = await abrir();
  return new Promise<unknown>((resolver, rejeitar) => {
    const transacao = db.transaction(loja, modo);
    const pedido = fazer(transacao.objectStore(loja));
    transacao.oncomplete = () => resolver(pedido.result);
    transacao.onabort = () => rejeitar(new Error("indexeddb"));
  });
}

/** O que sai do banco não tem tipo garantido: `ler` e `listar` o declaram. */
async function usar(loja: Loja, modo: IDBTransactionMode, fazer: Fazer): Promise<unknown> {
  try {
    return await executar(loja, modo, fazer);
  } catch {
    return undefined;
  }
}

export const ler = async <T>(loja: Loja, chave: string) =>
  (await usar(loja, "readonly", (objetos) => objetos.get(chave))) as T | undefined;

/** Na ordem das chaves: os ULIDs da fila saem do mais antigo para o mais novo. */
export const listar = async <T>(loja: Loja): Promise<T[]> =>
  ((await usar(loja, "readonly", (objetos) => objetos.getAll())) ?? []) as T[];

export const gravar = (loja: Loja, chave: string, valor: unknown) =>
  usar(loja, "readwrite", (objetos) => objetos.put(valor, chave));

export const apagar = (loja: Loja, chave: string) =>
  usar(loja, "readwrite", (objetos) => objetos.delete(chave));

/**
 * `indisponivel`: o banco não abre (ex.: modo restrito), então não há o que apagar.
 * `falhou`: o banco abre mas não deixa apagar, e isso nunca pode virar "apagado" (FFN-T10-CA-24).
 */
export type Limpeza = "apagado" | "indisponivel" | "falhou";

/** Quanto o aviso de armazenamento indisponível fica na tela antes de encerrar a sessão. */
export const ATRASO_AVISO_MS = 3000;

export const AVISO_SEM_ARMAZENAMENTO =
  "Não foi possível acessar o armazenamento deste aparelho. Se você usa o app em modo restrito, não há dados guardados; se não, as cópias offline ficam bloqueadas até a próxima limpeza.";

/** Diferente dos outros acessos, a limpeza não engole o erro: quem apaga precisa saber se deu certo. */
export async function esvaziar(loja: Loja): Promise<Limpeza> {
  try {
    await abrir();
  } catch {
    return "indisponivel";
  }
  return executar(loja, "readwrite", (objetos) => objetos.clear()).then(
    () => "apagado",
    () => "falhou",
  );
}
