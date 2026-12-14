/** FFN-T01 — o mês de relance. Orçamentos e sugestões chegam nas releases 0.5 e 0.6. */
import { formatarReais, hojeEmSaoPaulo } from "@famfinance/core";
import { useId, useState, type ReactNode } from "react";

import { copiaSalva, useConsulta, useOnline } from "../../api";
import { Aviso, Carregando } from "../../componentes/Estados";
import { SeletorDeMes } from "../../componentes/SeletorDeMes";
import { Link, useAtalho } from "../../navegacao";
import { diaMes } from "../lancamentos/acoes";
import { somarMeses, type OpcaoConta, type Tipo } from "../lancamentos/tipos";
import { DespesaRapida } from "../lancar/DespesaRapida";
import { useFila } from "../lancar/envio";

interface Totais {
  receitasCentavos: number;
  despesasCentavos: number;
}

interface Painel {
  mes: string;
  atualizadoEm: string;
  saldoContasCentavos: number;
  previsto: Totais;
  pago: Totais;
  vencimentos: {
    id: string;
    tipo: Tipo;
    descricao: string;
    valorCentavos: number;
    vencimento: string;
    atrasado: boolean;
  }[];
}

const HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

/** "hoje às 18:40" ou "07/12 às 18:40". */
function quando(instante: string): string {
  const data = new Date(instante);
  const dia = hojeEmSaoPaulo(data);
  return `${dia === hojeEmSaoPaulo() ? "hoje" : diaMes(dia)} às ${HORA.format(data)}`;
}

/** O ano só aparece quando não é o corrente: há atrasos antigos. */
const dataCurta = (data: string) =>
  data.slice(0, 4) === hojeEmSaoPaulo().slice(0, 4)
    ? diaMes(data)
    : `${diaMes(data)}/${data.slice(0, 4)}`;

function Cartao(props: { titulo: string; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={`min-w-0 rounded-md border border-border bg-surface p-4 ${props.className ?? ""}`}
    >
      <h3 id={id} className="text-lg">
        {props.titulo}
      </h3>
      {props.children}
    </section>
  );
}

function Valores({ linhas }: { linhas: [string, number][] }) {
  return (
    <dl className="mt-2 space-y-1">
      {linhas.map(([rotulo, centavos]) => (
        <div key={rotulo} className="flex flex-wrap justify-between gap-x-3">
          <dt className="text-text-muted">{rotulo}</dt>
          <dd className="font-semibold">{formatarReais(centavos)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Numeros({ painel }: { painel: Painel }) {
  return (
    <div className="mt-4 grid items-start gap-3 tablet:grid-cols-2 desktop:grid-cols-3">
      <Cartao titulo="Saldo das contas">
        <p className="mt-2 text-2xl font-semibold wrap-anywhere">
          {formatarReais(painel.saldoContasCentavos)}
        </p>
      </Cartao>
      <Cartao titulo="Previsto no mês" className="tablet:col-start-1 desktop:col-start-auto">
        <Valores
          linhas={[
            ["A receber", painel.previsto.receitasCentavos],
            ["A pagar", painel.previsto.despesasCentavos],
          ]}
        />
      </Cartao>
      <Cartao titulo="Pago no mês" className="tablet:col-start-1 desktop:col-start-auto">
        <Valores
          linhas={[
            ["Recebido", painel.pago.receitasCentavos],
            ["Pago", painel.pago.despesasCentavos],
          ]}
        />
      </Cartao>
      <Cartao
        titulo="Atrasados e próximos 7 dias"
        className="tablet:col-start-2 tablet:row-span-3 tablet:row-start-1 desktop:col-span-3 desktop:col-start-1 desktop:row-span-1 desktop:row-start-2"
      >
        {painel.vencimentos.length === 0 ? (
          <p className="mt-2">Nada vence nos próximos 7 dias.</p>
        ) : (
          <ul role="list" className="mt-2 divide-y divide-border">
            {painel.vencimentos.map((item) => (
              <li key={item.id}>
                <Link
                  para={`/lancamentos?mes=${item.vencimento.slice(0, 7)}&abrir=${item.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block font-medium underline wrap-anywhere">
                      {item.descricao}
                    </span>
                    <span
                      className={`block text-sm ${item.atrasado ? "font-semibold" : "text-text-muted"}`}
                    >
                      {dataCurta(item.vencimento)}
                      {item.atrasado && " · atrasado"}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold">
                    {item.tipo === "despesa" ? "-" : "+"}
                    {formatarReais(item.valorCentavos)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}

function Falha({ aoTentarDeNovo }: { aoTentarDeNovo: () => void }) {
  return (
    <Aviso alerta>
      <p>Não conseguimos atualizar agora.</p>
      <button type="button" className="botao mt-2" onClick={aoTentarDeNovo}>
        Tentar de novo
      </button>
    </Aviso>
  );
}

export function PaginaPainel() {
  const online = useOnline();
  // Uma despesa rápida enviada atualiza os números sem recarregar a página.
  const { enviadas } = useFila();
  const [mes, setMes] = useState(() => hojeEmSaoPaulo().slice(0, 7));
  const [revisao, setRevisao] = useState(0);
  const [lancando, setLancando] = useState(false);
  const url = `/api/v1/painel?mes=${mes}`;
  const consulta = useConsulta<Painel>(url, revisao + enviadas);
  const contas = useConsulta<{ contas: OpcaoConta[] }>("/api/v1/contas", revisao);
  // Guardados já na abertura, para a despesa rápida funcionar sem internet.
  useConsulta("/api/v1/categorias", revisao);
  useConsulta("/api/v1/lancamentos?tipo=despesa&estado=pago", revisao);

  const mudarMes = (quantos: number) => {
    if (!lancando) setMes(somarMeses(mes, quantos));
  };
  useAtalho("ArrowLeft", () => mudarMes(-1));
  useAtalho("ArrowRight", () => mudarMes(1));
  useAtalho("n", () => setLancando(true));

  // Com erro, o que já tinha sido visto continua na tela.
  const painel =
    consulta.estado === "ok"
      ? consulta.dados
      : consulta.estado === "falha"
        ? copiaSalva<Painel>(url)
        : undefined;
  const semConta = contas.estado === "ok" && contas.dados.contas.length === 0;

  return (
    <div className="pb-16 tablet:pb-0">
      <h1 className="text-3xl">Painel</h1>
      <SeletorDeMes mes={mes} aoMudar={setMes} />

      {!online && painel && (
        <Aviso>Sem internet. Mostrando os dados de {quando(painel.atualizadoEm)}.</Aviso>
      )}
      {consulta.estado === "falha" && <Falha aoTentarDeNovo={() => setRevisao((n) => n + 1)} />}
      {consulta.estado === "carregando" && <Carregando />}

      {semConta ? (
        <Aviso>
          <p>Comece cadastrando uma conta.</p>
          <Link para="/contas" className="botao mt-2">
            Cadastrar conta
          </Link>
        </Aviso>
      ) : (
        painel && (
          <>
            <Numeros painel={painel} />
            <p className="mt-3 text-sm text-text-muted">
              Atualizado {quando(painel.atualizadoEm)}.
            </p>
          </>
        )
      )}

      <div className="fixed inset-x-0 bottom-12.25 bg-background px-4 py-2 tablet:static tablet:mt-4 tablet:p-0">
        <button
          type="button"
          className="botao-primario w-full tablet:w-auto"
          onClick={() => setLancando(true)}
        >
          Lançar despesa
        </button>
      </div>
      <p className="mt-3 hidden text-sm text-text-muted desktop:block">
        Atalhos: ← e → mudam o mês, N lança uma despesa, ? abre a ajuda.
      </p>
      {lancando && <DespesaRapida aoFechar={() => setLancando(false)} />}
    </div>
  );
}
