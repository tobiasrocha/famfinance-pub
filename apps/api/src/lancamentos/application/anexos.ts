/** FFN-RF-026 / FFN-ADR-013 — anexar, entregar e excluir comprovantes. */
import { FalhaDeRegra } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { LIMITE_ANEXO_BYTES, tipoDoConteudo, type Anexo } from "../domain/anexo";

import type { ArmazenamentoArquivos, RepositorioAnexos, RepositorioLancamentos } from "./portas";

interface Dependencias {
  anexos: RepositorioAnexos;
  arquivos: ArmazenamentoArquivos;
}

export async function anexarArquivo(
  identidade: Identidade,
  id: string,
  lancamentoId: string,
  conteudo: Uint8Array,
  { anexos, arquivos, lancamentos }: Dependencias & { lancamentos: RepositorioLancamentos },
): Promise<Mudanca<Anexo>> {
  const { familiaId } = exigirAdulto(identidade);
  const repetido = async (): Promise<Mudanca<Anexo> | undefined> => {
    const existente = await anexos.buscar(familiaId, id);
    if (!existente) return undefined;
    // A mesma chave em outro lançamento é outro pedido.
    if (existente.anexo.lancamentoId !== lancamentoId) throw new FalhaDeRegra("estado");
    return { entidadeId: id, antes: null, depois: existente.anexo, repetida: true };
  };
  const anterior = await repetido();
  if (anterior) return anterior;

  const lancamento = await lancamentos.buscar(familiaId, lancamentoId);
  if (!lancamento) throw new FalhaDeRegra("nao_encontrado");
  // No conciliado, o comprovante só se consulta.
  if (lancamento.estado === "conciliado") throw new FalhaDeRegra("estado");
  if (conteudo.byteLength > LIMITE_ANEXO_BYTES) throw new FalhaDeRegra("arquivo_grande");
  const tipoMime = tipoDoConteudo(conteudo);
  if (!tipoMime) throw new FalhaDeRegra("tipo_arquivo");

  const anexo: Anexo = { id, lancamentoId, tipoMime, tamanhoBytes: conteudo.byteLength };
  // Sem o nome original, que pode trazer dado pessoal.
  const chave = `anexos/${familiaId}/${lancamentoId}/${id}`;
  await arquivos.guardar(chave, conteudo, tipoMime);
  let criado: boolean;
  try {
    criado = await anexos.criar(familiaId, anexo, chave, new Date().toISOString());
  } catch (erro) {
    // Arquivo sem registro ninguém acha nem apaga.
    await arquivos.apagar(chave);
    throw erro;
  }
  if (criado) return { entidadeId: id, antes: null, depois: anexo };
  // Perdeu a corrida para o mesmo envio: o arquivo é o mesmo e fica.
  const corrida = await repetido();
  if (corrida) return corrida;
  await arquivos.apagar(chave);
  throw new FalhaDeRegra("estado");
}

export async function obterAnexo(
  identidade: Identidade,
  id: string,
  { anexos, arquivos }: Dependencias,
): Promise<{ anexo: Anexo; conteudo: ReadableStream }> {
  const { familiaId } = exigirAdulto(identidade);
  const registro = await anexos.buscar(familiaId, id);
  const conteudo = registro && (await arquivos.abrir(registro.chave));
  if (!registro || !conteudo) throw new FalhaDeRegra("nao_encontrado");
  return { anexo: registro.anexo, conteudo };
}

export async function excluirAnexo(
  identidade: Identidade,
  id: string,
  { anexos, arquivos, lancamentos }: Dependencias & { lancamentos: RepositorioLancamentos },
): Promise<Mudanca<Anexo & { excluido?: true }>> {
  const { familiaId } = exigirAdulto(identidade);
  const registro = await anexos.buscar(familiaId, id);
  if (!registro) throw new FalhaDeRegra("nao_encontrado");
  const lancamento = await lancamentos.buscar(familiaId, registro.anexo.lancamentoId);
  if (lancamento?.estado === "conciliado") throw new FalhaDeRegra("estado");
  // Primeiro o registro: se o arquivo falhar, sobra um órfão, nunca um link quebrado.
  await anexos.excluir(familiaId, id);
  await arquivos.apagar(registro.chave);
  return { entidadeId: id, antes: registro.anexo, depois: { ...registro.anexo, excluido: true } };
}
