/** FFN-RF-026 — comprovante: JPEG, PNG ou PDF de até 10 MB, conferido pelo conteúdo. */
export const LIMITE_ANEXO_BYTES = 10 * 1024 * 1024;

export type TipoMime = "image/jpeg" | "image/png" | "application/pdf";

export interface Anexo {
  id: string;
  lancamentoId: string;
  tipoMime: TipoMime;
  tamanhoBytes: number;
}

/** Os primeiros bytes de cada formato aceito. */
const ASSINATURAS: [TipoMime, number[]][] = [
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["application/pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]],
];

/** O nome e o tipo informados por quem envia não valem. */
export const tipoDoConteudo = (bytes: Uint8Array): TipoMime | undefined =>
  ASSINATURAS.find(([, inicio]) => inicio.every((byte, i) => bytes[i] === byte))?.[0];
