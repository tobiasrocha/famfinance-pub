/** FFN-T04-CA-10 a CA-13 — receber o arquivo e guardá-lo, sem ler as transações (FFN-B-062). */
import { FalhaDeRegra, gerarUlid } from "@famfinance/core";

import type { Mudanca } from "../../_plataforma/auditoria/decorator";
import { exigirAdulto, type Identidade } from "../../_plataforma/auth/identidade";
import { bancoEFormatoValidos, conferirTipo } from "../domain/entrada";
import type { ResumoImportacao } from "../domain/importacao";
import { MAX_BYTES } from "../domain/ler-extrato";

import type { ArmazenamentoArquivos, ConsultaContas, RepositorioImportacoes } from "./portas";

export interface EntradaImportacao {
  contaId: string;
  banco: string;
  formato: string;
  conteudo: Uint8Array;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const resumo = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(resumo), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function receberImportacao(
  identidade: Identidade,
  { contaId, banco, formato, conteudo }: EntradaImportacao,
  deps: { importacoes: RepositorioImportacoes; arquivos: ArmazenamentoArquivos; contas: ConsultaContas },
): Promise<Mudanca<ResumoImportacao>> {
  const { familiaId, usuarioId } = exigirAdulto(identidade);
  if (!bancoEFormatoValidos(banco, formato)) throw new FalhaDeRegra("validacao");
  if (conteudo.byteLength > MAX_BYTES) throw new FalhaDeRegra("arquivo_grande");
  if (!conferirTipo(formato, conteudo)) throw new FalhaDeRegra("tipo_arquivo");
  const conta = await deps.contas.buscar(familiaId, contaId);
  if (!conta) throw new FalhaDeRegra("nao_encontrado");
  if (conta.arquivada) throw new FalhaDeRegra("conta_arquivada");

  const id = gerarUlid();
  // Sem o nome original, que pode trazer dado pessoal.
  const chaveR2 = `extratos/${familiaId}/${id}`;
  const resumo: ResumoImportacao = { id, contaId, banco, formato, status: "recebida" };
  await deps.arquivos.guardar(chaveR2, conteudo);
  try {
    await deps.importacoes.criar(
      familiaId,
      { ...resumo, chaveR2, hashArquivo: await sha256(conteudo), criadaPor: usuarioId },
      new Date().toISOString(),
    );
  } catch (erro) {
    // Arquivo sem registro ninguém acha nem apaga.
    // Se o R2 falhar aqui, o erro que importa é o do registro.
    await deps.arquivos.apagar(chaveR2).catch(() => undefined);
    throw erro;
  }
  return { entidadeId: id, antes: null, depois: resumo };
}
