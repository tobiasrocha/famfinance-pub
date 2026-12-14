/** FFN-RF-029 / FFN-T10-CA-06 — histórico de alterações, para administrador e adulto. */
import type { RepositorioAuditoria } from "../../_plataforma/auditoria/decorator";
import type { Identidade } from "../../_plataforma/auth/identidade";
import { exigirAdulto } from "../../_plataforma/auth/identidade";

const LIMITE = 100;

export async function consultarAuditoria(identidade: Identidade, auditoria: RepositorioAuditoria) {
  return auditoria.listar(exigirAdulto(identidade).familiaId, LIMITE);
}
