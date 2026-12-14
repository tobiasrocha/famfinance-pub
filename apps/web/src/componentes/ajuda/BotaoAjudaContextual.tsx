/**
 * FFN-22-CA-02 — botão "?" de cada tela: tela cheia no celular, gaveta lateral nos
 * demais. A tela de origem continua montada, então nada do que foi digitado se perde.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useState } from "react";

import { useAtalho } from "../../navegacao";

import { ArtigoAjuda } from "./ArtigoAjuda";

export function BotaoAjudaContextual({ slug }: { slug: string }) {
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState(slug);

  const mudar = useCallback(
    (abrir: boolean) => {
      setAtual(slug);
      setAberto(abrir);
    },
    [slug],
  );
  useAtalho(
    "?",
    useCallback(() => mudar(true), [mudar]),
  );

  return (
    <Dialog.Root open={aberto} onOpenChange={mudar}>
      <Dialog.Trigger className="botao rounded-full" aria-label="Ajuda desta tela">
        ?
      </Dialog.Trigger>
      <Dialog.Portal>
        {/* Não usar Dialog.Overlay: ele injeta <style>, que a CSP bloqueia (FFN-07).
            A rolagem da página é travada em estilos.css. */}
        <div className="fixed inset-0 bg-text/40" aria-hidden="true" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 overflow-y-auto bg-background p-4 shadow-md tablet:left-auto tablet:w-96"
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="font-heading text-xl font-semibold">Ajuda</Dialog.Title>
            <Dialog.Close className="botao">Fechar</Dialog.Close>
          </div>
          <ArtigoAjuda slug={atual} aoAbrir={setAtual} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
