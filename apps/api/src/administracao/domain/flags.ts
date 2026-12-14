/** FFN-19 — flags conhecidas e o padrão de cada uma quando não há registro no banco. */
const PADRAO_DAS_FLAGS = {
  help_center_enabled: true, // dono: administrador; permanente
  sugestoes_enabled: false, // dono: administrador; permanente
} as const;

export type ChaveFlag = keyof typeof PADRAO_DAS_FLAGS;

export interface FlagGravada {
  chave: string;
  ligada: boolean;
}

export interface Flag {
  chave: ChaveFlag;
  ligada: boolean;
}

export function ehChaveFlag(chave: string): chave is ChaveFlag {
  return Object.hasOwn(PADRAO_DAS_FLAGS, chave);
}

/** Todas as flags conhecidas, com o valor gravado ou o padrão. */
export function estadoDasFlags(gravadas: FlagGravada[]): Flag[] {
  const valores = new Map(gravadas.map((flag) => [flag.chave, flag.ligada]));
  return (Object.keys(PADRAO_DAS_FLAGS) as ChaveFlag[]).map((chave) => ({
    chave,
    ligada: valores.get(chave) ?? PADRAO_DAS_FLAGS[chave],
  }));
}

export function flagsAtivas(gravadas: FlagGravada[]): ChaveFlag[] {
  return estadoDasFlags(gravadas)
    .filter((flag) => flag.ligada)
    .map((flag) => flag.chave);
}
