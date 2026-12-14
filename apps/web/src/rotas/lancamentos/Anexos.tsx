/** FFN-RF-026 / FFN-T03-CA-04 — anexar foto ou PDF, ver e excluir. */
import { gerarUlid } from "@famfinance/core";
import { useEffect, useRef, useState } from "react";

import { Campo, CLASSE_CONTROLE } from "../../componentes/Campo";
import { Aviso } from "../../componentes/Estados";

import type { Anexo } from "./tipos";

const LIMITE_BYTES = 10 * 1024 * 1024;
const ACEITOS = ["image/jpeg", "image/png", "application/pdf"];
/** Lado maior da foto enviada: sobra para ler um comprovante. */
const LADO_MAXIMO = 3000;

const GRANDE = "O arquivo passa do limite de 10 MB.";
const TIPO = "Envie uma foto (JPEG ou PNG) ou um PDF.";
const HEIC =
  "Fotos HEIC não são aceitas. No iPhone, em Ajustes › Câmera › Formatos, escolha “Mais compatível”, ou envie uma captura de tela.";
const FALHA = "Não conseguimos agora. Confira a internet e tente de novo.";

const nomeDoTipo = (tipo: string) => (tipo === "application/pdf" ? "PDF" : "Foto");

const tamanho = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;

/** Redesenhar a foto descarta os metadados, como o local onde foi tirada. */
async function semMetadados(arquivo: File): Promise<Blob> {
  if (arquivo.type === "application/pdf") return arquivo;
  const imagem = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
  const tela = document.createElement("canvas");
  tela.width = Math.round(imagem.width * escala);
  tela.height = Math.round(imagem.height * escala);
  tela.getContext("2d")?.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  return new Promise((resolver, recusar) =>
    tela.toBlob((blob) => (blob ? resolver(blob) : recusar(new Error())), arquivo.type, 0.9),
  );
}

function recusa(arquivo: File): string | undefined {
  if (/hei[cf]/i.test(arquivo.type) || /\.hei[cf]$/i.test(arquivo.name)) return HEIC;
  if (!ACEITOS.includes(arquivo.type)) return TIPO;
  if (arquivo.size > LIMITE_BYTES) return GRANDE;
  return undefined;
}

export function Anexos(props: {
  lancamentoId: string;
  anexos: Anexo[];
  aoMudar: (anexos: Anexo[]) => void;
  /** Conciliado: só consultar. */
  somenteLeitura?: boolean;
}) {
  const [anexos, setAnexos] = useState(props.anexos);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [excluindo, setExcluindo] = useState("");
  const [foto, setFoto] = useState<{ id: string; url: string }>();
  // A mesma chave ao reenviar o mesmo arquivo: não duplica (FFN-ADR-011).
  const chaves = useRef(new Map<string, string>());

  useEffect(() => () => void (foto && URL.revokeObjectURL(foto.url)), [foto]);

  const guardar = (novos: Anexo[]) => {
    setAnexos(novos);
    props.aoMudar(novos);
  };

  async function enviar(arquivo: File) {
    const motivo = recusa(arquivo);
    setErro(motivo ?? "");
    if (motivo) return;
    setOcupado(true);
    const conteudo = await semMetadados(arquivo).catch(() => undefined);
    if (!conteudo) {
      setErro("Não conseguimos ler esta imagem.");
      setOcupado(false);
      return;
    }
    const marca = `${arquivo.name}|${arquivo.size}|${arquivo.lastModified}`;
    const chave = chaves.current.get(marca) ?? gerarUlid();
    chaves.current.set(marca, chave);
    const formulario = new FormData();
    formulario.set("arquivo", conteudo, "comprovante");
    const resposta = await fetch(`/api/v1/lancamentos/${props.lancamentoId}/anexos`, {
      method: "POST",
      headers: { "idempotency-key": chave },
      body: formulario,
    }).catch(() => undefined);
    setOcupado(false);
    if (resposta?.ok) {
      chaves.current.delete(marca);
      const novo = (await resposta.json()) as Anexo;
      guardar([...anexos.filter((a) => a.id !== novo.id), novo]);
    } else if (resposta?.status === 413) setErro(GRANDE);
    else if (resposta?.status === 422) setErro(TIPO);
    else setErro(FALHA);
  }

  // Busca o arquivo em vez de navegar até a API, que devolveria a tela do app.
  async function abrir(anexo: Anexo) {
    setErro("");
    const resposta = await fetch(`/api/v1/anexos/${anexo.id}`, { redirect: "manual" }).catch(
      () => undefined,
    );
    if (!resposta?.ok) return setErro(FALHA);
    const url = URL.createObjectURL(await resposta.blob());
    if (anexo.tipoMime !== "application/pdf") return setFoto({ id: anexo.id, url });
    const link = document.createElement("a");
    link.href = url;
    link.download = "comprovante.pdf";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function excluir(id: string) {
    setErro("");
    setOcupado(true);
    const resposta = await fetch(`/api/v1/anexos/${id}`, { method: "DELETE" }).catch(
      () => undefined,
    );
    setOcupado(false);
    setExcluindo("");
    if (!resposta?.ok && resposta?.status !== 404) return setErro(FALHA);
    if (foto?.id === id) setFoto(undefined);
    guardar(anexos.filter((a) => a.id !== id));
  }

  if (props.somenteLeitura && anexos.length === 0) return null;

  return (
    <section aria-label="Comprovantes" className="mt-4 border-t border-border pt-4">
      <h3 className="font-medium">Comprovantes</h3>
      <ul className="mt-2 space-y-2">
        {anexos.map((anexo, i) => {
          const nome = `${nomeDoTipo(anexo.tipoMime)} ${i + 1}`;
          return (
            <li key={anexo.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {nome} · {tamanho(anexo.tamanhoBytes)}
              </span>
              <span className="flex gap-2">
                <button type="button" className="botao" onClick={() => void abrir(anexo)}>
                  {anexo.tipoMime === "application/pdf" ? "Baixar" : "Ver"}
                  <span className="sr-only"> {nome}</span>
                </button>
                {!props.somenteLeitura && (
                  <button
                    type="button"
                    className="botao"
                    disabled={ocupado}
                    onClick={() =>
                      excluindo === anexo.id ? void excluir(anexo.id) : setExcluindo(anexo.id)
                    }
                  >
                    {excluindo === anexo.id ? "Confirmar exclusão" : "Excluir"}
                    <span className="sr-only"> {nome}</span>
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {foto && (
        <div className="mt-2">
          <img src={foto.url} alt="Comprovante" className="w-full rounded-md" />
          <button type="button" className="botao mt-2" onClick={() => setFoto(undefined)}>
            Fechar foto
          </button>
        </div>
      )}
      {!props.somenteLeitura && (
        <>
          <Campo rotulo="Anexar foto ou PDF">
            {(ligacao) => (
              <input
                {...ligacao}
                type="file"
                accept={ACEITOS.join(",")}
                className={`${CLASSE_CONTROLE} py-2`}
                disabled={ocupado}
                onChange={(e) => {
                  const [arquivo] = e.target.files ?? [];
                  // Limpa para o mesmo arquivo poder ser escolhido de novo.
                  e.target.value = "";
                  if (arquivo) void enviar(arquivo);
                }}
              />
            )}
          </Campo>
          <p className="mt-1 text-sm text-text-muted">
            Até 10 MB. O arquivo é guardado como você enviar: se tiver CPF, endereço ou dado de
            saúde, os outros adultos da família também verão.
          </p>
        </>
      )}
      {ocupado && <p role="status">Aguarde…</p>}
      {erro && <Aviso alerta>{erro}</Aviso>}
    </section>
  );
}
