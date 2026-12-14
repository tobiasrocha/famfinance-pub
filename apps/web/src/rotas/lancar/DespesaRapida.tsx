/** FFN-T02 — despesa em até 3 toques; nasce paga na data escolhida (FFN-RF-003). */
import { ehDataIso, gerarUlid, hojeEmSaoPaulo, lerCentavos } from "@famfinance/core";
import { useState, type FormEvent } from "react";

import { useConsulta } from "../../api";
import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Dialogo } from "../../componentes/Dialogo";
import { Aviso, Carregando } from "../../componentes/Estados";
import { Link } from "../../navegacao";
import { ULTIMA_CONTA } from "../../offline/ultima-conta";
import { OpcoesDeCategoria } from "../lancamentos/OpcoesDeCategoria";
import type { OpcaoCategoria, OpcaoConta, PaginaDeLancamentos } from "../lancamentos/tipos";

import { agendar, type Despesa } from "./envio";

const ATALHOS = 5;

/** As categorias que mais aparecem nos lançamentos recentes. */
function maisUsadas(
  categorias: OpcaoCategoria[],
  recentes: PaginaDeLancamentos["itens"],
): OpcaoCategoria[] {
  const usos = new Map<string, number>();
  for (const { categoriaId } of recentes) {
    if (categoriaId !== null) usos.set(categoriaId, (usos.get(categoriaId) ?? 0) + 1);
  }
  return categorias
    .filter((categoria) => usos.has(categoria.id))
    .sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0))
    .slice(0, ATALHOS);
}

type Erros = Partial<Record<"valor" | "categoria" | "conta" | "data", string>>;

export function DespesaRapida({
  aoFechar,
  inicial,
}: {
  aoFechar: () => void;
  /** Uma despesa recusada, para ajustar e reenviar com a mesma chave. */
  inicial?: Despesa;
}) {
  const [revisao, setRevisao] = useState(0);
  const contas = useConsulta<{ contas: OpcaoConta[] }>("/api/v1/contas", revisao);
  const categorias = useConsulta<OpcaoCategoria[]>("/api/v1/categorias", revisao);
  const recentes = useConsulta<PaginaDeLancamentos>(
    "/api/v1/lancamentos?tipo=despesa&estado=pago",
    revisao,
  );

  const [valor, setValor] = useState(() =>
    inicial ? (inicial.payload.valorCentavos / 100).toFixed(2).replace(".", ",") : "",
  );
  const [categoriaId, setCategoriaId] = useState(inicial?.payload.categoriaId ?? "");
  const [contaEscolhida, setContaEscolhida] = useState(inicial?.payload.contaId);
  const [data, setData] = useState(() => inicial?.payload.vencimento ?? hojeEmSaoPaulo());
  const [descricao, setDescricao] = useState(inicial?.payload.descricao ?? "");
  const [erros, setErros] = useState<Erros>({});

  const ativas = contas.estado === "ok" ? contas.dados.contas : [];
  const ultima = localStorage.getItem(ULTIMA_CONTA);
  // A conta de uma despesa recusada pode ter sido arquivada.
  const contaId =
    (
      ativas.find((conta) => conta.id === contaEscolhida) ??
      ativas.find((conta) => conta.id === ultima) ??
      ativas[0]
    )?.id ?? "";
  const despesas =
    categorias.estado === "ok"
      ? categorias.dados.filter((c) => c.tipo === "despesa" && c.arquivadaEm === null)
      : [];
  const atalhos = maisUsadas(despesas, recentes.estado === "ok" ? recentes.dados.itens : []);

  const fechar = () => {
    // Fechar um ajuste não perde nada: a despesa continua guardada.
    if (inicial || valor.trim() === "" || window.confirm("Descartar esta despesa?")) aoFechar();
  };

  function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const centavos = lerCentavos(valor);
    const novos: Erros = {
      ...((centavos === undefined || centavos <= 0) && {
        valor: "Informe um valor maior que zero.",
      }),
      ...(!despesas.some((c) => c.id === categoriaId) && { categoria: "Escolha uma categoria." }),
      ...(contaId === "" && { conta: "Escolha uma conta." }),
      ...(!ehDataIso(data) && { data: "Informe a data." }),
    };
    setErros(novos);
    if (centavos === undefined || Object.keys(novos).length > 0) {
      requestAnimationFrame(() =>
        formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    localStorage.setItem(ULTIMA_CONTA, contaId);
    agendar({
      clientId: inicial?.clientId ?? gerarUlid(),
      criadoEm: inicial?.criadoEm ?? new Date().toISOString(),
      payload: {
        tipo: "despesa",
        contaId,
        categoriaId,
        ...(descricao.trim() !== "" && { descricao: descricao.trim() }),
        valorCentavos: centavos,
        vencimento: data,
        pagoEm: data,
      },
    });
    aoFechar();
  }

  const falhou = contas.estado === "falha" || categorias.estado === "falha";
  const carregando = contas.estado === "carregando" || categorias.estado === "carregando";
  const semConta = contas.estado === "ok" && ativas.length === 0;

  return (
    <Dialogo titulo={inicial ? "Ajustar despesa" : "Nova despesa"} aoFechar={fechar} gaveta>
      {semConta ? (
        <Aviso>
          <p>Cadastre uma conta antes de lançar.</p>
          <Link para="/contas" className="link inline-flex min-h-11 items-center">
            Ir para Contas
          </Link>
        </Aviso>
      ) : (
        <form noValidate onSubmit={salvar} className="flex flex-col">
          <Campo rotulo="Valor (R$)" erro={erros.valor}>
            {(ligacao) => (
              <input
                {...ligacao}
                data-foco-inicial
                className={`${CLASSE_CONTROLE} text-2xl`}
                inputMode="decimal"
                autoComplete="off"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            )}
          </Campo>
          {falhou && (
            <Aviso alerta>
              <p>Não conseguimos carregar as categorias e contas.</p>
              <button type="button" className="botao mt-2" onClick={() => setRevisao((n) => n + 1)}>
                Tentar de novo
              </button>
            </Aviso>
          )}
          {carregando && <Carregando />}
          {!falhou && !carregando && (
            <>
              {atalhos.length > 0 && (
                <div role="group" aria-label="Recentes" className="mt-3 flex flex-wrap gap-2">
                  {atalhos.map((categoria) => (
                    <button
                      key={categoria.id}
                      type="button"
                      className="botao aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary"
                      aria-pressed={categoriaId === categoria.id}
                      onClick={() => setCategoriaId(categoria.id)}
                    >
                      {categoria.nome}
                    </button>
                  ))}
                </div>
              )}
              <Campo rotulo="Categoria" erro={erros.categoria}>
                {(ligacao) => (
                  <select
                    {...ligacao}
                    className={CLASSE_CONTROLE}
                    value={categoriaId}
                    onChange={(e) => setCategoriaId(e.target.value)}
                  >
                    <option value="">Escolha…</option>
                    <OpcoesDeCategoria categorias={despesas} />
                  </select>
                )}
              </Campo>
              <div className="tablet:grid tablet:grid-cols-2 tablet:gap-x-3 desktop:block">
                <Campo rotulo="Conta" erro={erros.conta}>
                  {(ligacao) => (
                    <select
                      {...ligacao}
                      className={CLASSE_CONTROLE}
                      value={contaId}
                      onChange={(e) => setContaEscolhida(e.target.value)}
                    >
                      {ativas.map((conta) => (
                        <option key={conta.id} value={conta.id}>
                          {conta.nome}
                        </option>
                      ))}
                    </select>
                  )}
                </Campo>
                <Campo rotulo="Data" erro={erros.data}>
                  {(ligacao) => (
                    <input
                      {...ligacao}
                      type="date"
                      className={CLASSE_CONTROLE}
                      value={data}
                      onChange={(e) => setData(e.target.value)}
                    />
                  )}
                </Campo>
              </div>
              <Campo rotulo="Descrição (opcional)">
                {(ligacao) => (
                  <input
                    {...ligacao}
                    className={CLASSE_CONTROLE}
                    maxLength={200}
                    autoComplete="off"
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                  />
                )}
              </Campo>
            </>
          )}
          <div className="sticky bottom-0 mt-2 bg-background py-2">
            <button type="submit" className="botao-primario w-full" disabled={falhou || carregando}>
              Salvar
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
