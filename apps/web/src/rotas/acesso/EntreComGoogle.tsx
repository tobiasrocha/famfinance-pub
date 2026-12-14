/**
 * FFN-T10-CA-10 — o administrador que entrou por código de e-mail é recusado e vê como
 * seguir. Tela de bloqueio: sem dados da pessoa nem finanças; o logout é do Access na borda.
 *
 * Sem botão de ajuda contextual: não há sessão nem flags (o /eu falhou). A orientação é
 * inline; o artigo correspondente fica na T-004.7.
 * Dos 6 estados, o App cobre carregando e o componente cobre online/offline (sucesso e
 * sem permissão); vazio, erro e parcial não se aplicam a uma tela de bloqueio.
 */
import { Aviso } from "../../componentes/Estados";

export const CAMINHO_SAIR = "/cdn-cgi/access/logout";

export function EntreComGoogle({ online }: { online: boolean }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 p-4 tablet:p-8">
      <h1 className="text-3xl">Entre com Google</h1>
      <p>
        Administradores entram pelo Google, com verificação em duas etapas. Saia e entre de novo
        escolhendo Google.
      </p>
      {online ? (
        <a href={CAMINHO_SAIR} className="botao-primario self-start">
          Sair e entrar com Google
        </a>
      ) : (
        <>
          <Aviso alerta>Sem internet. Conecte-se para sair e entrar com Google.</Aviso>
          {/* aria-disabled (e não disabled) mantém o botão focável para leitores de tela, sem
              link e sem ação; opacity-50 indica o estado inativo. */}
          <button
            type="button"
            aria-disabled="true"
            className="botao-primario self-start opacity-50"
          >
            Sair e entrar com Google
          </button>
        </>
      )}
    </main>
  );
}
