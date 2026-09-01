/**
 * Local de embarque definido na marcação do paciente.
 * Valores persistidos em `agendamentos.local_embarque`.
 * Agendamentos antigos podem permanecer sem valor (null).
 */
export const LOCAIS_EMBARQUE = ["praca_polo", "residencia"] as const;

export type LocalEmbarque = (typeof LOCAIS_EMBARQUE)[number];

export const LOCAL_EMBARQUE_LABEL: Record<LocalEmbarque, string> = {
  praca_polo: "Praça/Polo",
  residencia: "Residência",
};

export function labelLocalEmbarque(valor: string | null | undefined): string {
  if (valor && (LOCAIS_EMBARQUE as readonly string[]).includes(valor)) {
    return LOCAL_EMBARQUE_LABEL[valor as LocalEmbarque];
  }
  return "";
}
