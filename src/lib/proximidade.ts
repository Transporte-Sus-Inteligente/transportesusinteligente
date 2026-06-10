import { supabase } from "@/integrations/supabase/client";
import type { Agendamento } from "@/lib/agendamentos";

export type AgendamentoProximo = {
  agendamento: Agendamento;
  motivo: "MESMO_CEP" | "MESMA_UNIDADE" | "MESMO_BAIRRO" | "MESMO_MUNICIPIO";
};

export type CriteriosProximidade = {
  data_viagem: string;
  unidade_destino?: string | null;
  municipio_destino?: string | null;
  bairro_destino?: string | null;
  cep_destino?: string | null;
  horario_procedimento?: string | null;
  ignorarId?: string | null;
};

function norm(v?: string | null) {
  return (v ?? "").trim().toLowerCase();
}

function minutos(hhmm?: string | null) {
  if (!hhmm) return null;
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/** Janela de horário compatível: procedimentos a menos de 120 min de distância,
 * sem fazer ninguém chegar após o seu próprio horário. */
function horariosCompativeis(a?: string | null, b?: string | null) {
  const ma = minutos(a);
  const mb = minutos(b);
  if (ma == null || mb == null) return true;
  return Math.abs(ma - mb) <= 120;
}

export async function detectarProximidade(criterios: CriteriosProximidade): Promise<AgendamentoProximo[]> {
  const { data, error } = await supabase
    .from("agendamentos")
    .select("*")
    .eq("data_viagem", criterios.data_viagem)
    .neq("status", "Cancelado");
  if (error) throw error;
  const rows = (data ?? []).filter((r) => r.id !== criterios.ignorarId);
  const resultado: AgendamentoProximo[] = [];
  const cep = (criterios.cep_destino ?? "").replace(/\D/g, "");
  const unid = norm(criterios.unidade_destino);
  const mun = norm(criterios.municipio_destino);
  const bairro = norm(criterios.bairro_destino);

  for (const r of rows) {
    if (!horariosCompativeis(criterios.horario_procedimento, r.horario_procedimento)) continue;

    const rCep = (r.cep ?? "").replace(/\D/g, "");
    const rUnid = norm(r.unidade_destino);
    const rMun = norm(r.municipio_destino);
    const rBairro = norm(r.bairro);

    if (cep && rCep && cep === rCep) { resultado.push({ agendamento: r, motivo: "MESMO_CEP" }); continue; }
    if (unid && rUnid && unid === rUnid) { resultado.push({ agendamento: r, motivo: "MESMA_UNIDADE" }); continue; }
    if (bairro && rBairro && bairro === rBairro && mun && rMun && mun === rMun) {
      resultado.push({ agendamento: r, motivo: "MESMO_BAIRRO" });
      continue;
    }
    if (mun && rMun && mun === rMun) { resultado.push({ agendamento: r, motivo: "MESMO_MUNICIPIO" }); continue; }
  }

  return resultado;
}

export const MOTIVO_LABEL: Record<AgendamentoProximo["motivo"], string> = {
  MESMO_CEP: "Mesmo CEP",
  MESMA_UNIDADE: "Mesma unidade",
  MESMO_BAIRRO: "Mesmo bairro",
  MESMO_MUNICIPIO: "Mesmo município",
};
