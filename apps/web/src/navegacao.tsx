/** Rotas pelo History API e atalhos de teclado; sem biblioteca de roteamento. */
import { useEffect, useSyncExternalStore, type ReactNode } from "react";

function assinar(avisar: () => void) {
  window.addEventListener("popstate", avisar);
  return () => window.removeEventListener("popstate", avisar);
}

export const useCaminho = () => useSyncExternalStore(assinar, () => window.location.pathname);

export function navegar(caminho: string) {
  window.history.pushState(null, "", caminho);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

export function Link(props: {
  para: string;
  children: ReactNode;
  className?: string;
  atual?: boolean;
}) {
  return (
    <a
      href={props.para}
      className={props.className}
      aria-current={props.atual ? "page" : undefined}
      onClick={(evento) => {
        // Ctrl/Cmd+clique continua abrindo em nova aba.
        if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
        evento.preventDefault();
        navegar(props.para);
      }}
    >
      {props.children}
    </a>
  );
}

/** Dispara fora de campos de texto, para não roubar o que está sendo digitado. */
export function useAtalho(tecla: string, acao: () => void) {
  useEffect(() => {
    const ouvir = (evento: KeyboardEvent) => {
      const alvo = evento.target as HTMLElement;
      if (evento.key !== tecla || evento.ctrlKey || evento.metaKey || evento.altKey) return;
      if (alvo.closest("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector('[role="dialog"]')) return;
      evento.preventDefault();
      acao();
    };
    window.addEventListener("keydown", ouvir);
    return () => window.removeEventListener("keydown", ouvir);
  }, [tecla, acao]);
}
