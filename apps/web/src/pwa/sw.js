/**
 * FFN-ADR-009 — guarda só a casca do app (telas, estilos, fontes e ícones).
 * Nunca toca em `/api/*` (dados) nem em `/cdn-cgi/*` (login do Cloudflare Access),
 * e nunca guarda redirecionamento ou erro. A versão e a lista são preenchidas no build.
 */
const CACHE = "famfinance-__VERSAO__";
const ARQUIVOS = __ARQUIVOS__;

async function guardar() {
  const cache = await caches.open(CACHE);
  await Promise.all(
    ARQUIVOS.map(async (caminho) => {
      const resposta = await fetch(caminho, { cache: "no-cache" });
      // Sessão vencida devolve a tela de login: melhor falhar e tentar na próxima.
      if (!resposta.ok || resposta.redirected) throw new Error(caminho);
      await cache.put(caminho, resposta);
    }),
  );
  await self.skipWaiting();
}

async function limpar() {
  const nomes = await caches.keys();
  await Promise.all(
    nomes
      .filter((nome) => nome.startsWith("famfinance-") && nome !== CACHE)
      .map((nome) => caches.delete(nome)),
  );
  await self.clients.claim();
}

self.addEventListener("install", (evento) => evento.waitUntil(guardar()));
self.addEventListener("activate", (evento) => evento.waitUntil(limpar()));

self.addEventListener("fetch", (evento) => {
  const { request } = evento;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/cdn-cgi/")) return;

  // Navegação é rede primeiro, para o login do Access acontecer.
  if (request.mode === "navigate") {
    evento.respondWith(fetch(request).catch(() => caches.match("/")));
  } else if (ARQUIVOS.includes(url.pathname)) {
    evento.respondWith(caches.match(url.pathname).then((salvo) => salvo ?? fetch(request)));
  }
});
