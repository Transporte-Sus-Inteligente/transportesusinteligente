/**
 * Regra operacional de local de embarque.
 *
 * Quando o horário de saída do veículo é exatamente 03:00 ou 05:00, o embarque
 * padrão do município é na residência do paciente. Fora desses horários o campo
 * permanece de preenchimento manual.
 *
 * IMPORTANTE: esta regra é aplicada SOMENTE em formulários (estado local),
 * nunca em atualização retroativa de registros já gravados.
 */
export const LOCAL_EMBARQUE_RESIDENCIA = "Residência";

const HORARIOS_RESIDENCIA = new Set(["03:00", "05:00"]);

export function horaHHMM(valor: string | null | undefined): string {
  const m = String(valor ?? "").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return "";
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export function saidaExigeResidencia(horarioSaida: string | null | undefined): boolean {
  return HORARIOS_RESIDENCIA.has(horaHHMM(horarioSaida));
}

export type ResultadoEmbarque = {
  /** Novo valor sugerido para o campo de local de embarque. */
  local: string;
  /** Foi preenchido automaticamente pela regra? */
  automatico: boolean;
  /** Precisa de confirmação do usuário porque havia valor manual diferente. */
  precisaConfirmar: boolean;
};

/**
 * Calcula o próximo valor do campo local de embarque ao mudar o horário de saída.
 *
 * @param novaSaida        novo horário de saída digitado
 * @param localAtual       valor atual do campo
 * @param preenchidoAuto   se o valor atual foi preenchido automaticamente por esta regra
 */
export function aplicarRegraEmbarque(
  novaSaida: string | null | undefined,
  localAtual: string,
  preenchidoAuto: boolean,
): ResultadoEmbarque {
  const atual = (localAtual ?? "").trim();
  if (saidaExigeResidencia(novaSaida)) {
    if (atual === LOCAL_EMBARQUE_RESIDENCIA) {
      return { local: LOCAL_EMBARQUE_RESIDENCIA, automatico: true, precisaConfirmar: false };
    }
    if (atual && !preenchidoAuto) {
      // Valor manual diferente: não sobrescrever silenciosamente.
      return { local: atual, automatico: false, precisaConfirmar: true };
    }
    return { local: LOCAL_EMBARQUE_RESIDENCIA, automatico: true, precisaConfirmar: false };
  }
  // Saiu de 03:00/05:00 → limpa apenas o que foi preenchido automaticamente.
  if (preenchidoAuto && atual === LOCAL_EMBARQUE_RESIDENCIA) {
    return { local: "", automatico: false, precisaConfirmar: false };
  }
  return { local: atual, automatico: false, precisaConfirmar: false };
}
