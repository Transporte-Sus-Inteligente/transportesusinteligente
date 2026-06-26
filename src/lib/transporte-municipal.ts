/**
 * Etapa L.1 — Fundação do Transporte Municipal de Barra do Piraí.
 *
 * Este arquivo concentra as constantes e helpers usados para classificar
 * agendamentos entre os fluxos de transporte. Nenhuma tela é criada nesta
 * etapa: a fundação serve apenas para separar os registros municipais dos
 * registros intermunicipais existentes (e abrir espaço para hemodiálise no
 * futuro) sem alterar o comportamento atual.
 */

export const TIPOS_TRANSPORTE = ["intermunicipal", "municipal", "hemodialise"] as const;
export type TipoTransporte = typeof TIPOS_TRANSPORTE[number];

export const TIPO_TRANSPORTE_LABEL: Record<TipoTransporte, string> = {
  intermunicipal: "Intermunicipal",
  municipal: "Municipal",
  hemodialise: "Hemodiálise",
};

export const TIPOS_ATENDIMENTO_MUNICIPAL = [
  "curativo",
  "consulta",
  "terapia",
  "exame",
  "procedimento",
  "outros",
] as const;
export type TipoAtendimentoMunicipal = typeof TIPOS_ATENDIMENTO_MUNICIPAL[number];

export const TIPO_ATENDIMENTO_MUNICIPAL_LABEL: Record<TipoAtendimentoMunicipal, string> = {
  curativo: "Curativo",
  consulta: "Consulta",
  terapia: "Terapia",
  exame: "Exame",
  procedimento: "Procedimento",
  outros: "Outros",
};

export function isTipoTransporte(v: unknown): v is TipoTransporte {
  return typeof v === "string" && (TIPOS_TRANSPORTE as readonly string[]).includes(v);
}

export function isTipoAtendimentoMunicipal(v: unknown): v is TipoAtendimentoMunicipal {
  return typeof v === "string" && (TIPOS_ATENDIMENTO_MUNICIPAL as readonly string[]).includes(v);
}

/** Tipo padrão para qualquer fluxo legado / leitura sem filtro explícito. */
export const TIPO_TRANSPORTE_PADRAO: TipoTransporte = "intermunicipal";
