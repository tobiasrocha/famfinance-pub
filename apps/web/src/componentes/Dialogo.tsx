/** Janela de formulário: tela cheia no celular, centralizada nos demais ou gaveta no desktop. */
import * as Dialog from "@radix-ui/react-dialog";
import { useRef, type ReactNode } from "react";

const GAVETA =
  "desktop:top-0 desktop:right-0 desktop:left-auto desktop:h-dvh desktop:max-h-none desktop:translate-x-0 desktop:translate-y-0 desktop:rounded-none";

const FOLHA = "max-tablet:top-auto max-tablet:max-h-[85dvh] max-tablet:rounded-t-lg";

export function Dialogo(props: {
  titulo: string;
  aoFechar: () => void;
  /** No desktop, painel lateral em vez de janela central (FFN-T02). */
  gaveta?: boolean;
  /** No celular, folha presa embaixo em vez de tela cheia. */
  folha?: boolean;
  children: ReactNode;
}) {
  const origem = useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root open onOpenChange={(aberto) => !aberto && props.aoFechar()}>
      <Dialog.Portal>
        {/* Sem Dialog.Overlay: ele injeta <style>, que a CSP bloqueia (FFN-07). */}
        <div className="fixed inset-0 bg-text/40" aria-hidden="true" />
        <Dialog.Content
          aria-describedby={undefined}
          // Sem Dialog.Trigger, o Radix não sabe para onde devolver o foco.
          onOpenAutoFocus={(evento) => {
            origem.current = document.activeElement as HTMLElement | null;
            const campo = (evento.target as HTMLElement).querySelector<HTMLElement>(
              "[data-foco-inicial]",
            );
            if (!campo) return;
            evento.preventDefault();
            campo.focus();
          }}
          onCloseAutoFocus={(evento) => {
            evento.preventDefault();
            origem.current?.focus();
          }}
          className={`fixed inset-0 overflow-y-auto bg-background p-4 shadow-md tablet:inset-auto tablet:top-1/2 tablet:left-1/2 tablet:max-h-[90dvh] tablet:w-full tablet:max-w-md tablet:-translate-x-1/2 tablet:-translate-y-1/2 tablet:rounded-lg ${props.gaveta ? GAVETA : ""} ${props.folha ? FOLHA : ""}`}
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="font-heading text-xl font-semibold">
              {props.titulo}
            </Dialog.Title>
            <Dialog.Close className="botao">Fechar</Dialog.Close>
          </div>
          {props.children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
