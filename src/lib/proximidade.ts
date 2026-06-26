import { supabase } from "@/integrations/supabase/client";
import type { Agendamento } from "@/lib/agendamentos";

export type MotivoProximidade =
  | "MESMO_CEP"
  | "PREFIXO_CEP"
  | "MESMA_UNIDADE"
  | "MESMO_BAIRRO"
  | "MESMO_MUNICIPIO";

export type NivelProximidade = "alta" | "media_alta" | "media" | "baixa";

export type AgendamentoProximo = {
  agendamento: Agendamento;
  motivo: MotivoProximidade;
  nivel: NivelProximidade;
  score: number;
};

export type CriteriosProximidade = {
  data_viagem: string;
  unidade_destino?: string | null;
  municipio_destino?: string | null;
  bairro_destino?: string | null;
  cep_destino?: string | null;
  horario_procedimento?: string | null;
  ignorarId?: string | null;
  tipo_transporte?: "intermunicipal" | "municipal" | "hemodialise";
};


/** Remove traços, pontos, espaços e qualquer caractere não numérico do CEP. */
export function normalizarCEP(v?: string | null): string {
  return (v ?? "").replace(/\D/g, "");
}

/** Primeiros 5 dígitos do CEP (após normalização). */
export function prefixoCEP(v?: string | null): string {
  return normalizarCEP(v).slice(0, 5);
}

function norm(v?: string | null) {
  return (v ?? "").trim().toLowerCase();
}

function minutos(hhmm?: string | null) {
  if (!hhmm) return null;
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function horariosCompativeis(a?: string | null, b?: string | null) {
  const ma = minutos(a);
  const mb = minutos(b);
  if (ma == null || mb == null) return true;
  return Math.abs(ma - mb) <= 120;
}

/** Classificação local — sugestiva, nunca obrigatória. */
export function classificarProximidade(
  base: { cep?: string | null; bairro?: string | null; municipio?: string | null; unidade?: string | null },
  outro: { cep?: string | null; bairro?: string | null; municipio?: string | null; unidade?: string | null },
): { motivo: MotivoProximidade; nivel: NivelProximidade; score: number } | null {
  const cepA = normalizarCEP(base.cep);
  const cepB = normalizarCEP(outro.cep);
  if (cepA && cepB && cepA === cepB) return { motivo: "MESMO_CEP", nivel: "alta", score: 100 };
  const pA = prefixoCEP(base.cep);
  const pB = prefixoCEP(outro.cep);
  if (pA && pB && pA === pB) return { motivo: "PREFIXO_CEP", nivel: "media_alta", score: 80 };
  const uA = norm(base.unidade);
  const uB = norm(outro.unidade);
  if (uA && uB && uA === uB) return { motivo: "MESMA_UNIDADE", nivel: "media_alta", score: 75 };
  const bA = norm(base.bairro), bB = norm(outro.bairro);
  const mA = norm(base.municipio), mB = norm(outro.municipio);
  if (bA && bB && bA === bB && mA && mB && mA === mB) return { motivo: "MESMO_BAIRRO", nivel: "media", score: 60 };
  if (mA && mB && mA === mB) return { motivo: "MESMO_MUNICIPIO", nivel: "baixa", score: 30 };
  return null;
}

export async function detectarProximidade(criterios: CriteriosProximidade): Promise<AgendamentoProximo[]> {
  const { data, error } = await supabase
    .from("agendamentos")
    .select("*")
    .eq("data_viagem", criterios.data_viagem)
    .eq("tipo_transporte", criterios.tipo_transporte ?? "intermunicipal")
    .neq("status", "Cancelado");
  if (error) throw error;
  const rows = (data ?? []).filter((r) => r.id !== criterios.ignorarId);

  const resultado: AgendamentoProximo[] = [];

  for (const r of rows) {
    if (!horariosCompativeis(criterios.horario_procedimento, r.horario_procedimento)) continue;
    const cls = classificarProximidade(
      { cep: criterios.cep_destino, bairro: criterios.bairro_destino, municipio: criterios.municipio_destino, unidade: criterios.unidade_destino },
      { cep: r.cep, bairro: r.bairro, municipio: r.municipio_destino, unidade: r.unidade_destino },
    );
    if (cls) resultado.push({ agendamento: r, ...cls });
  }

  resultado.sort((a, b) => b.score - a.score);
  return resultado;
}

export const MOTIVO_LABEL: Record<MotivoProximidade, string> = {
  MESMO_CEP: "Mesmo CEP",
  PREFIXO_CEP: "CEP próximo (5 primeiros dígitos)",
  MESMA_UNIDADE: "Mesma unidade",
  MESMO_BAIRRO: "Mesmo bairro",
  MESMO_MUNICIPIO: "Mesmo município",
};

export const NIVEL_LABEL: Record<NivelProximidade, string> = {
  alta: "Proximidade alta",
  media_alta: "Proximidade média/alta",
  media: "Proximidade média",
  baixa: "Proximidade baixa",
};

/** Ordem sugerida da rota — sem API externa. Usa município, bairro, prefixo do CEP e nome do destino. */
export type ParadaRota<T> = { item: T; ordem: number };

export function ordemSugeridaRota<T>(
  itens: T[],
  acessor: (t: T) => { municipio?: string | null; bairro?: string | null; cep?: string | null; unidade?: string | null; horario?: string | null },
): ParadaRota<T>[] {
  const arr = [...itens].map((item) => ({ item, k: acessor(item) }));
  arr.sort((a, b) => {
    // Prioridade 1: horário do compromisso — nunca voltar a um horário anterior depois de um posterior.
    const ha = (a.k.horario ?? "").slice(0, 5);
    const hb = (b.k.horario ?? "").slice(0, 5);
    if (ha && hb && ha !== hb) return ha.localeCompare(hb);
    if (ha && !hb) return -1;
    if (!ha && hb) return 1;
    // Prioridade 2..5: município → bairro → unidade → prefixo CEP.
    const mun = norm(a.k.municipio).localeCompare(norm(b.k.municipio));
    if (mun) return mun;
    const bairro = norm(a.k.bairro).localeCompare(norm(b.k.bairro));
    if (bairro) return bairro;
    const uni = norm(a.k.unidade).localeCompare(norm(b.k.unidade));
    if (uni) return uni;
    return prefixoCEP(a.k.cep).localeCompare(prefixoCEP(b.k.cep));
  });
  return arr.map((x, i) => ({ item: x.item, ordem: i + 1 }));
}
