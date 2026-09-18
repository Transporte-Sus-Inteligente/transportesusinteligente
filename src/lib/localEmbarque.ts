/**
 * Local de embarque definido na marcação do paciente.
 * Valores persistidos em `agendamentos.local_embarque`.
 * Agendamentos antigos podem permanecer sem valor (null).
 */
export const LOCAIS_EMBARQUE = ["praca", "polo", "residencia", "praca_polo"] as const;

export type LocalEmbarque = (typeof LOCAIS_EMBARQUE)[number];

export const LOCAL_EMBARQUE_LABEL: Record<LocalEmbarque, string> = {
  praca: "Praça",
  polo: "Polo",
  praca_polo: "Praça/Polo",
  residencia: "Residência",
};

export const TEXTO_EMBARQUE_PRACA = "PRAÇA NILO PEÇANHA";
export const TEXTO_EMBARQUE_POLO = "PÁTIO DO POLO DE EMERGÊNCIA (UPA - SANTA CASA)";
export const TEXTO_EMBARQUE_LEGADO = `${TEXTO_EMBARQUE_PRACA} / ${TEXTO_EMBARQUE_POLO}`;

export function labelLocalEmbarque(valor: string | null | undefined): string {
  if (valor && (LOCAIS_EMBARQUE as readonly string[]).includes(valor)) {
    return LOCAL_EMBARQUE_LABEL[valor as LocalEmbarque];
  }
  return "";
}

/** Resolve apenas os pontos definidos pela Logística; demais valores usam a residência. */
export function textoLocalEmbarque(
  valor: string | null | undefined,
  enderecoResidencial: string,
): string {
  if (valor === "praca") return TEXTO_EMBARQUE_PRACA;
  if (valor === "polo") return TEXTO_EMBARQUE_POLO;
  if (valor === "praca_polo") return TEXTO_EMBARQUE_LEGADO;
  return enderecoResidencial;
}
