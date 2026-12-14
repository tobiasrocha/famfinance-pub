/** Só no app publicado: no desenvolvimento a cópia atrapalharia as mudanças. */
export function registrarServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    // Sem o service worker o app continua funcionando, só não abre sem internet.
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
