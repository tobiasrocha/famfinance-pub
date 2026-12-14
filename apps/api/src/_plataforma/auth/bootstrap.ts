/**
 * FFN-ADR-005 / FFN-ADR-015 — resolve a identidade e, no primeiro acesso, cria o
 * administrador de `ADMIN_BOOTSTRAP_EMAIL`. Com `usuarios` já populada, a variável não
 * cria ninguém. O administrador (inclusive o primeiro) só entra por Google: o método é
 * conferido antes de criar.
 */
import {
  exigirGoogleDoAdministrador,
  type Identidade,
  type RegraMetodoLogin,
  type RepositorioIdentidade,
} from "./identidade";

export async function resolverIdentidade(
  repositorio: RepositorioIdentidade,
  emailAutenticado: string,
  emailBootstrap: string | undefined,
  { modo, metodo, observador }: RegraMetodoLogin,
): Promise<Identidade> {
  const email = emailAutenticado.trim().toLowerCase();
  let membro = await repositorio.buscarMembroAtivo(email);
  // A própria requisição já conferiu o método antes de criar; não repetir.
  let regraConferida = false;
  if (membro === undefined && email === emailBootstrap?.trim().toLowerCase()) {
    if (!(await repositorio.existeUsuario())) {
      await exigirGoogleDoAdministrador(
        "administrador",
        metodo,
        modo,
        observador && ((evento) => observador(evento, undefined)),
      );
      regraConferida = true;
      await repositorio.criarPrimeiroAdministrador(email);
    }
    // Outra requisição simultânea pode ter criado o administrador: sempre relê.
    membro = await repositorio.buscarMembroAtivo(email);
  }
  if (membro !== undefined && !regraConferida) {
    const existente = membro;
    await exigirGoogleDoAdministrador(
      existente.papel,
      metodo,
      modo,
      observador && ((evento) => observador(evento, existente)),
    );
  }
  return membro === undefined ? { tipo: "sem_cadastro", email } : { tipo: "membro", ...membro };
}
