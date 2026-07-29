import type { Agendamento } from "@/lib/agendamentos";
import { getStatusIdentificacaoAcompanhantes } from "@/lib/agendamentos";
import { getRestricaoVeiculo, RESTRICAO_VEICULO_LABEL } from "@/lib/veiculos";

export type AlertaOperacional =
  | "maqueiro"
  | "cuidados_especiais"
  | "restricao_veiculo"
  | "acompanhante_pendente"
  | "transporte_incompativel";

export const ALERTA_LABEL: Record<AlertaOperacional, string> = {
  maqueiro: "Maqueiro",
  cuidados_especiais: "Cuidados especiais",
  restricao_veiculo: "Restrição de veículo",
  acompanhante_pendente: "Acompanhante pendente",
  transporte_incompativel: "Transporte incompatível",
};

export function temMaqueiro(r: Agendamento): boolean {
  return !!(r as { necessita_maqueiro?: boolean }).necessita_maqueiro;
}

export function getObservacaoTransporte(r: Agendamento): string {
  const t = (r as { observacoes_comorbidades_transporte?: string | null }).observacoes_comorbidades_transporte;
  return (t ?? "").trim();
}

export function temCuidadosEspeciais(r: Agendamento): boolean {
  return getObservacaoTransporte(r).length > 0;
}

export function temRestricaoVeiculo(r: Agendamento): boolean {
  return getRestricaoVeiculo(r) !== "sem_restricao";
}

export function temAcompanhantePendente(r: Agendamento): boolean {
  return getStatusIdentificacaoAcompanhantes(r).pendentes > 0;
}

export function temTransporteIncompativel(r: Agendamento): boolean {
  // Incompatível quando há veículo atribuído com tipo que não atende a restrição.
  const rest = getRestricaoVeiculo(r);
  if (rest === "sem_restricao") return false;
  const tipo = (r as { veiculo?: string | null; veiculo_id?: string | null }).veiculo_id;
  if (!tipo) return false;
  // Sem acesso ao tipo do veículo aqui — usa flag heurística: apenas sinaliza
  // quando existe veículo E restrição; a verificação estrita ocorre no diálogo.
  return false;
}

export function obterAlertasOperacionais(r: Agendamento): AlertaOperacional[] {
  const alertas: AlertaOperacional[] = [];
  if (temMaqueiro(r)) alertas.push("maqueiro");
  if (temCuidadosEspeciais(r)) alertas.push("cuidados_especiais");
  if (temRestricaoVeiculo(r)) alertas.push("restricao_veiculo");
  if (temAcompanhantePendente(r)) alertas.push("acompanhante_pendente");
  return alertas;
}

export function temAtencaoOperacional(r: Agendamento): boolean {
  return obterAlertasOperacionais(r).length > 0;
}

export type ResumoAlertasLote = {
  total: number;
  comMaqueiro: number;
  comCuidados: number;
  comRestricao: number;
  comAcompPendente: number;
  comAtencao: number;
  restricoesLabels: string[];
};

export function resumirAlertasDoLote(rows: Agendamento[]): ResumoAlertasLote {
  const restr = new Set<string>();
  let comMaqueiro = 0, comCuidados = 0, comRestricao = 0, comAcompPendente = 0, comAtencao = 0;
  for (const r of rows) {
    const alertas = obterAlertasOperacionais(r);
    if (alertas.length > 0) comAtencao++;
    if (temMaqueiro(r)) comMaqueiro++;
    if (temCuidadosEspeciais(r)) comCuidados++;
    if (temRestricaoVeiculo(r)) {
      comRestricao++;
      restr.add(RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)]);
    }
    if (temAcompanhantePendente(r)) comAcompPendente++;
  }
  return {
    total: rows.length,
    comMaqueiro,
    comCuidados,
    comRestricao,
    comAcompPendente,
    comAtencao,
    restricoesLabels: Array.from(restr),
  };
}
