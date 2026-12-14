/** FFN-T03 — painel do item: corrige o que ainda pode mudar e oferece as ações do estado. */
import { Dialogo } from "../../componentes/Dialogo";

import { rotuloPagar } from "./acoes";
import { Anexos } from "./Anexos";
import { FormularioLancamento } from "./FormularioLancamento";
import type { Anexo, Lancamento, OpcaoCategoria, OpcaoConta } from "./tipos";

export function DetalheLancamento(props: {
  lancamento: Lancamento;
  contas: OpcaoConta[];
  categorias: OpcaoCategoria[];
  aoFechar: () => void;
  aoSalvar: (vencimento: string) => void;
  aoPagar: (item: Lancamento) => void;
  aoCancelar: (item: Lancamento) => void;
  aoDesfazerPagamento: (item: Lancamento) => void;
  aoReativar: (item: Lancamento) => void;
  aoEncerrarRepeticao: (item: Lancamento) => void;
  aoMudarAnexos: (item: Lancamento, anexos: Anexo[]) => void;
}) {
  const item = props.lancamento;
  const acao = (rotulo: string, ao: (item: Lancamento) => void) => (
    <button type="button" className="botao w-full" onClick={() => ao(item)}>
      {rotulo}
    </button>
  );
  const encerrar = item.recorrenciaId
    ? acao("Encerrar repetição", props.aoEncerrarRepeticao)
    : null;

  const comprovantes = (
    <Anexos
      lancamentoId={item.id}
      anexos={item.anexos ?? []}
      somenteLeitura={item.estado === "conciliado"}
      aoMudar={(anexos) => props.aoMudarAnexos(item, anexos)}
    />
  );

  if (item.estado === "previsto" || item.estado === "pago") {
    return (
      <FormularioLancamento
        lancamento={item}
        contas={props.contas}
        categorias={props.categorias}
        aoFechar={props.aoFechar}
        aoSalvar={props.aoSalvar}
        acoes={
          <>
            <div className="mt-4 space-y-2 border-t border-border pt-4">
              {item.estado === "previsto" ? (
                <>
                  {acao(rotuloPagar(item), props.aoPagar)}
                  {acao("Cancelar lançamento", props.aoCancelar)}
                </>
              ) : (
                acao("Desfazer pagamento", props.aoDesfazerPagamento)
              )}
              {encerrar}
            </div>
            {comprovantes}
          </>
        }
      />
    );
  }

  return (
    <Dialogo titulo="Lançamento" aoFechar={props.aoFechar} gaveta>
      <p className="mt-3 wrap-anywhere">{item.descricao}</p>
      {item.estado === "cancelado" ? (
        <div className="mt-4 space-y-2">
          {acao("Reativar", props.aoReativar)}
          {encerrar}
        </div>
      ) : (
        <p className="mt-2">Já conciliado com o extrato: não pode mais ser alterado.</p>
      )}
      {comprovantes}
    </Dialogo>
  );
}
