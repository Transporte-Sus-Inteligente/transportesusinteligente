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

/**
 * Ordem sugerida da rota — baseada no LOCAL DE DESTINO (unidade), não no endereço residencial do paciente.
 *
 * Regras:
 * 1) Agrupa por município de destino.
 * 2) Ordena os blocos de municípios pelo MENOR horário de procedimento naquele município
 *    (evita retornar ao mesmo município: todos de VR antes de sair para BM, quando os horários permitem).
 * 3) Dentro do município: horário → unidade → bairro da unidade → prefixo do CEP da unidade.
 *
 * Os campos `bairro`/`cep` no acessor devem referir-se à UNIDADE de destino (quando disponíveis).
 * Endereço residencial do paciente NÃO deve ser usado como critério principal.
 */
export type ParadaRota<T> = { item: T; ordem: number };

export function ordemSugeridaRota<T>(
  itens: T[],
  acessor: (t: T) => {
    municipio?: string | null;
    unidade?: string | null;
    bairro?: string | null;
    cep?: string | null;
    horario?: string | null;
  },
): ParadaRota<T>[] {
  const arr = itens.map((item) => ({ item, k: acessor(item) }));

  // Menor horário de procedimento por município (define ordem dos blocos).
  const menorHorarioPorMunicipio = new Map<string, string>();
  for (const { k } of arr) {
    const mun = norm(k.municipio);
    const h = (k.horario ?? "").slice(0, 5);
    if (!h) continue;
    const atual = menorHorarioPorMunicipio.get(mun);
    if (!atual || h.localeCompare(atual) < 0) {
      menorHorarioPorMunicipio.set(mun, h);
    }
  }

  arr.sort((a, b) => {
    const munA = norm(a.k.municipio);
    const munB = norm(b.k.municipio);
    // 1) Ordena blocos de municípios pelo menor horário do bloco.
    if (munA !== munB) {
      const hA = menorHorarioPorMunicipio.get(munA) ?? "99:99";
      const hB = menorHorarioPorMunicipio.get(munB) ?? "99:99";
      if (hA !== hB) return hA.localeCompare(hB);
      return munA.localeCompare(munB);
    }
    // 2) Dentro do mesmo município: horário → unidade → bairro da unidade → prefixo CEP.
    const ha = (a.k.horario ?? "").slice(0, 5);
    const hb = (b.k.horario ?? "").slice(0, 5);
    if (ha !== hb) {
      if (!ha) return 1;
      if (!hb) return -1;
      return ha.localeCompare(hb);
    }
    const uni = norm(a.k.unidade).localeCompare(norm(b.k.unidade));
    if (uni) return uni;
    const bairro = norm(a.k.bairro).localeCompare(norm(b.k.bairro));
    if (bairro) return bairro;
    return prefixoCEP(a.k.cep).localeCompare(prefixoCEP(b.k.cep));
  });

  return arr.map((x, i) => ({ item: x.item, ordem: i + 1 }));
}

/**
 * Agrupa itens em PARADAS (município + unidade) para sugerir rota por parada,
 * não por paciente. Cada parada carrega primeiro/último horário e a lista
 * completa de pacientes daquela unidade.
 */
export type ParadaRotaAgrupada<T> = {
  ordem: number;
  municipio: string;
  unidade: string;
  bairro: string | null;
  cep: string | null;
  primeiroHorario: string | null;
  ultimoHorario: string | null;
  quantidade: number;
  itens: T[];
};

export function agruparParadasRota<T>(
  itens: T[],
  acessor: (t: T) => {
    municipio?: string | null;
    unidade?: string | null;
    bairro?: string | null;
    cep?: string | null;
    horario?: string | null;
  },
): ParadaRotaAgrupada<T>[] {
  const grupos = new Map<string, { municipio: string; unidade: string; bairro: string | null; cep: string | null; itens: T[]; horarios: string[] }>();
  for (const item of itens) {
    const k = acessor(item);
    const municipio = (k.municipio ?? "").trim();
    const unidade = (k.unidade ?? "").trim();
    const key = `${norm(municipio)}||${norm(unidade)}`;
    let g = grupos.get(key);
    if (!g) {
      g = { municipio, unidade, bairro: k.bairro ?? null, cep: k.cep ?? null, itens: [], horarios: [] };
      grupos.set(key, g);
    }
    g.itens.push(item);
    const h = (k.horario ?? "").slice(0, 5);
    if (h) g.horarios.push(h);
  }

  // Menor horário por município (define ordem entre blocos)
  const menorPorMunicipio = new Map<string, string>();
  for (const g of grupos.values()) {
    const m = norm(g.municipio);
    const h = g.horarios.length ? [...g.horarios].sort()[0] : null;
    if (!h) continue;
    const atual = menorPorMunicipio.get(m);
    if (!atual || h < atual) menorPorMunicipio.set(m, h);
  }

  const arr = Array.from(grupos.values()).map((g) => {
    const sorted = [...g.horarios].sort();
    return {
      municipio: g.municipio,
      unidade: g.unidade,
      bairro: g.bairro,
      cep: g.cep,
      primeiroHorario: sorted[0] ?? null,
      ultimoHorario: sorted[sorted.length - 1] ?? null,
      quantidade: g.itens.length,
      itens: g.itens,
    };
  });

  arr.sort((a, b) => {
    const munA = norm(a.municipio);
    const munB = norm(b.municipio);
    if (munA !== munB) {
      const hA = menorPorMunicipio.get(munA) ?? "99:99";
      const hB = menorPorMunicipio.get(munB) ?? "99:99";
      if (hA !== hB) return hA.localeCompare(hB);
      return munA.localeCompare(munB);
    }
    const ha = a.primeiroHorario ?? "99:99";
    const hb = b.primeiroHorario ?? "99:99";
    if (ha !== hb) return ha.localeCompare(hb);
    const uni = norm(a.unidade).localeCompare(norm(b.unidade));
    if (uni) return uni;
    return prefixoCEP(a.cep).localeCompare(prefixoCEP(b.cep));
  });

  return arr.map((p, i) => ({ ordem: i + 1, ...p }));
}

