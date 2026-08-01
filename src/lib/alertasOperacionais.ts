import type { Agendamento } from "@/lib/agendamentos";
import { getStatusIdentificacaoAcompanhantes } from "@/lib/agendamentos";
import {
  getRestricaoVeiculo, RESTRICAO_VEICULO_LABEL,
  restricaoEhPrioridade, restricaoEhObrigatoria, prioridadeNaoAtendida,
} from "@/lib/veiculos";

export type AlertaOperacional =
  | "maqueiro"
  | "comorbidade"
  | "cuidados_especiais"
  | "restricao_veiculo"
  | "prioridade_carro_passeio"
  | "acompanhante_pendente"
  | "transporte_incompativel"
  | "prioridade_nao_atendida";

export const ALERTA_LABEL: Record<AlertaOperacional, string> = {
  maqueiro: "Maqueiro",
  comorbidade: "Comorbidade informada",
  cuidados_especiais: "Cuidado especial",
  restricao_veiculo: "Restrição de veículo",
  prioridade_carro_passeio: "Prioridade: carro de passeio",
  acompanhante_pendente: "Acompanhante pendente",
  transporte_incompativel: "Transporte incompatível",
  prioridade_nao_atendida: "Prioridade não atendida",
};

export function temMaqueiro(r: Agendamento): boolean {
  return !!(r as { necessita_maqueiro?: boolean }).necessita_maqueiro;
}

export function getObservacaoTransporte(r: Agendamento): string {
  const t = (r as { observacoes_comorbidades_transporte?: string | null }).observacoes_comorbidades_transporte;
  return (t ?? "").trim();
}

/** Comorbidades informadas no agendamento (campo clínico já existente). */
export function getComorbidades(r: Agendamento): string {
  return ((r as { comorbidades?: string | null }).comorbidades ?? "").trim();
}

export function temComorbidade(r: Agendamento): boolean {
  return getComorbidades(r).length > 0;
}

export function temCuidadosEspeciais(r: Agendamento): boolean {
  return getObservacaoTransporte(r).length > 0;
}

/** Restrição obrigatória (ambulância / passeio ou ambulância). */
export function temRestricaoVeiculo(r: Agendamento): boolean {
  return restricaoEhObrigatoria(getRestricaoVeiculo(r));
}

/** Prioridade operacional de carro de passeio (não bloqueante). */
export function temPrioridadeCarroPasseio(r: Agendamento): boolean {
  return restricaoEhPrioridade(getRestricaoVeiculo(r));
}

/** Qualquer necessidade de veículo cadastrada (prioridade ou obrigatória). */
export function temNecessidadeVeiculo(r: Agendamento): boolean {
  return getRestricaoVeiculo(r) !== "sem_restricao";
}

export function temAcompanhantePendente(r: Agendamento): boolean {
  return getStatusIdentificacaoAcompanhantes(r).pendentes > 0;
}

/** Prioridade de carro de passeio não atendida pelo veículo escolhido/atribuído. */
export function prioridadeNaoAtendidaNoAgendamento(
  r: Agendamento,
  tipoVeiculo: string | null | undefined,
): boolean {
  return prioridadeNaoAtendida(tipoVeiculo, getRestricaoVeiculo(r));
}

/**
 * Alertas que exigem atenção operacional.
 * Observação: acompanhante pendente NÃO é alerta/pendência — a identificação
 * dos acompanhantes é feita após a viagem e não deve bloquear a agenda.
 */
export function obterAlertasOperacionais(r: Agendamento): AlertaOperacional[] {
  const alertas: AlertaOperacional[] = [];
  if (temMaqueiro(r)) alertas.push("maqueiro");
  if (temComorbidade(r)) alertas.push("comorbidade");
  if (temCuidadosEspeciais(r)) alertas.push("cuidados_especiais");
  if (temRestricaoVeiculo(r)) alertas.push("restricao_veiculo");
  if (temPrioridadeCarroPasseio(r)) alertas.push("prioridade_carro_passeio");
  return alertas;
}


export function temAtencaoOperacional(r: Agendamento): boolean {
  return obterAlertasOperacionais(r).length > 0;
}

export type ResumoAlertasLote = {
  total: number;
  comMaqueiro: number;
  comComorbidade: number;
  comCuidados: number;
  comRestricao: number;
  comPrioridadePasseio: number;
  comAcompPendente: number;
  comAtencao: number;
  restricoesLabels: string[];
};

export function resumirAlertasDoLote(rows: Agendamento[]): ResumoAlertasLote {
  const restr = new Set<string>();
  let comMaqueiro = 0, comComorbidade = 0, comCuidados = 0, comRestricao = 0,
    comPrioridadePasseio = 0, comAcompPendente = 0, comAtencao = 0;
  for (const r of rows) {
    const alertas = obterAlertasOperacionais(r);
    if (alertas.length > 0) comAtencao++;
    if (temMaqueiro(r)) comMaqueiro++;
    if (temComorbidade(r)) comComorbidade++;
    if (temCuidadosEspeciais(r)) comCuidados++;
    if (temRestricaoVeiculo(r)) {
      comRestricao++;
      restr.add(RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)]);
    }
    if (temPrioridadeCarroPasseio(r)) comPrioridadePasseio++;
    if (temAcompanhantePendente(r)) comAcompPendente++;
  }
  return {
    total: rows.length,
    comMaqueiro,
    comComorbidade,
    comCuidados,
    comRestricao,
    comPrioridadePasseio,
    comAcompPendente,
    comAtencao,
    restricoesLabels: Array.from(restr),
  };
}
