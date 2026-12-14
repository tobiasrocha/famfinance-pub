/** Mês exibido, com os botões de voltar e avançar. */
import { nomeDoMes, somarMeses } from "../rotas/lancamentos/tipos";

export function SeletorDeMes({ mes, aoMudar }: { mes: string; aoMudar: (mes: string) => void }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-2 tablet:justify-start">
      <button
        type="button"
        className="botao"
        aria-label="Mês anterior"
        onClick={() => aoMudar(somarMeses(mes, -1))}
      >
        ‹
      </button>
      <h2 className="min-w-0 text-center text-xl tablet:w-56" aria-live="polite">
        {nomeDoMes(mes)}
      </h2>
      <button
        type="button"
        className="botao"
        aria-label="Próximo mês"
        onClick={() => aoMudar(somarMeses(mes, 1))}
      >
        ›
      </button>
    </div>
  );
}
