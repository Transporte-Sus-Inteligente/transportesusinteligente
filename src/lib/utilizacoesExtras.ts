import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getUsuarioAtual } from "./agendamentos";

// ============================================================
// UTILIZAÇÃO EXTRA DO VEÍCULO
// Uso operacional da frota que NÃO é transporte de pacientes.
// Nunca cria paciente, agendamento, procedimento ou unidade.
// ============================================================

export type UtilizacaoExtra = Database["public"]["Tables"]["utilizacoes_veiculo_extra"]["Row"];
export type UtilizacaoExtraInsert = Database["public"]["Tables"]["utilizacoes_veiculo_extra"]["Insert"];
export type UtilizacaoExtraUpdate = Database["public"]["Tables"]["utilizacoes_veiculo_extra"]["Update"];

/** Modo de condução: as três situações distintas suportadas pelo sistema. */
export type ModoMotorista = "motorista_definido" | "plantao" | "motorista_externo";

export const MODO_MOTORISTA_LABEL: Record<ModoMotorista, string> = {
  motorista_definido: "Motorista definido",
  plantao: "PLANTÃO",
  motorista_externo: "Motorista externo",
};

export function getModoMotorista(r: { modo_motorista?: string | null }): ModoMotorista {
  const v = String(r.modo_motorista ?? "motorista_definido");
  if (v === "plantao" || v === "motorista_externo") return v;
  return "motorista_definido";
}

/** PLANTÃO e MOTORISTA EXTERNO não são pendência de motorista. */
export function motoristaPendente(r: {
  modo_motorista?: string | null;
  motorista_id?: string | null;
  motorista_nome?: string | null;
}): boolean {
  const modo = getModoMotorista(r);
  if (modo !== "motorista_definido") return false;
  return !r.motorista_id && !String(r.motorista_nome ?? "").trim();
}

/** Rótulo único do motorista para exibição em qualquer tela. */
export function rotuloMotorista(r: {
  modo_motorista?: string | null;
  motorista_nome?: string | null;
}): string {
  const modo = getModoMotorista(r);
  if (modo === "plantao") return "PLANTÃO";
  const nome = String(r.motorista_nome ?? "").trim();
  if (nome) return nome;
  if (modo === "motorista_externo") return "Motorista externo";
  return "—";
}

export const TIPOS_UTILIZACAO = [
  "Conselho Municipal de Saúde",
  "Evento Municipal",
  "Apoio Administrativo",
  "Apoio a outra Secretaria",
  "Transporte de Material",
  "Reunião/Atividade Institucional",
  "Outro",
] as const;

export type TipoUtilizacao = (typeof TIPOS_UTILIZACAO)[number];

// ---------------- Horários ----------------

export function minutosDoHorario(t: string | null | undefined): number | null {
  const m = String(t ?? "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function hhmm(t: string | null | undefined): string {
  const min = minutosDoHorario(t);
  if (min === null) return "";
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

// ---------------- Leitura ----------------

export async function listarUtilizacoesExtras(filtros?: {
  data?: string;
  inicio?: string;
  fim?: string;
  veiculoId?: string;
  incluirCanceladas?: boolean;
}): Promise<UtilizacaoExtra[]> {
  let q = supabase.from("utilizacoes_veiculo_extra").select("*");
  if (filtros?.data) q = q.eq("data_utilizacao", filtros.data);
  if (filtros?.inicio) q = q.gte("data_utilizacao", filtros.inicio);
  if (filtros?.fim) q = q.lte("data_utilizacao", filtros.fim);
  if (filtros?.veiculoId) q = q.eq("veiculo_id", filtros.veiculoId);
  if (!filtros?.incluirCanceladas) q = q.eq("status", "ativa");
  const { data, error } = await q
    .order("data_utilizacao", { ascending: false })
    .order("hora_saida", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// ---------------- Conflitos ----------------

export type ConflitoExtra = {
  id: string;
  hora_saida: string;
  hora_retorno: string | null;
  tipo_utilizacao: string;
};

/** Sobreposição do período pretendido com UTILIZAÇÕES EXTRAS ativas do mesmo veículo/data. */
export function detectarConflitoUtilizacaoExtra(
  veiculoId: string,
  data: string,
  saida: string | null | undefined,
  retorno: string | null | undefined,
  ignorarId: string | null,
  utilizacoes: UtilizacaoExtra[],
): ConflitoExtra | null {
  const s = minutosDoHorario(saida);
  const r = minutosDoHorario(retorno);
  if (s === null || r === null) return null;
  for (const u of utilizacoes) {
    if (u.veiculo_id !== veiculoId) continue;
    if (u.data_utilizacao !== data) continue;
    if (u.status === "cancelada") continue;
    if (ignorarId && u.id === ignorarId) continue;
    const us = minutosDoHorario(u.hora_saida);
    const ur = minutosDoHorario(u.hora_retorno);
    if (us === null || ur === null) continue;
    if (us < r && s < ur) {
      return { id: u.id, hora_saida: hhmm(u.hora_saida), hora_retorno: hhmm(u.hora_retorno), tipo_utilizacao: u.tipo_utilizacao };
    }
  }
  return null;
}

export function mensagemConflitoExtra(c: ConflitoExtra): string {
  return `O veículo possui uma utilização extra entre ${c.hora_saida} e ${c.hora_retorno ?? "—"}.`;
}

/** Conflito com VIAGENS DE PACIENTES do mesmo veículo/data (sentido inverso). */
export function detectarConflitoComViagens(
  veiculoId: string,
  data: string,
  saida: string,
  retorno: string,
  agendamentos: {
    veiculo_id: string | null;
    data_viagem: string;
    status: string;
    horario_saida: string | null;
    horario_retorno_previsto: string | null;
  }[],
): { saida: string; retorno: string } | null {
  const s = minutosDoHorario(saida);
  const r = minutosDoHorario(retorno);
  if (s === null || r === null) return null;
  for (const a of agendamentos) {
    if (a.veiculo_id !== veiculoId) continue;
    if (a.data_viagem !== data) continue;
    if (a.status === "Cancelado") continue;
    const as = minutosDoHorario(a.horario_saida);
    const ar = minutosDoHorario(a.horario_retorno_previsto);
    if (as === null || ar === null) continue;
    if (as < r && s < ar) return { saida: hhmm(a.horario_saida), retorno: hhmm(a.horario_retorno_previsto) };
  }
  return null;
}

// ---------------- Escrita ----------------

export type UtilizacaoExtraForm = {
  data_utilizacao: string;
  veiculo_id: string;
  modo_motorista: ModoMotorista;
  motorista_id: string | null;
  motorista_nome: string | null;
  hora_saida: string;
  hora_retorno: string;
  tipo_utilizacao: string;
  finalidade: string;
  destino: string | null;
  municipio: string | null;
  solicitante: string | null;
  observacoes: string | null;
};

function validar(form: UtilizacaoExtraForm) {
  if (!form.data_utilizacao) throw new Error("Informe a data da utilização.");
  if (!form.veiculo_id) throw new Error("Selecione o veículo.");
  const s = minutosDoHorario(form.hora_saida);
  const r = minutosDoHorario(form.hora_retorno);
  if (s === null) throw new Error("Informe o horário de saída (HH:mm).");
  if (r === null) throw new Error("Informe o horário previsto de retorno (HH:mm).");
  if (r <= s) throw new Error("O horário de retorno deve ser maior que o horário de saída.");
  if (!form.tipo_utilizacao) throw new Error("Selecione o tipo de utilização.");
  if (!String(form.finalidade ?? "").trim()) throw new Error("Informe a finalidade da utilização.");
  if (form.modo_motorista === "motorista_definido" && !form.motorista_id) {
    throw new Error("Selecione o motorista ou marque a condução como PLANTÃO.");
  }
}

function payload(form: UtilizacaoExtraForm) {
  return {
    data_utilizacao: form.data_utilizacao,
    veiculo_id: form.veiculo_id,
    modo_motorista: form.modo_motorista,
    motorista_id: form.modo_motorista === "motorista_definido" ? form.motorista_id : null,
    motorista_nome: form.modo_motorista === "motorista_definido" ? form.motorista_nome : null,
    hora_saida: form.hora_saida,
    hora_retorno: form.hora_retorno,
    tipo_utilizacao: form.tipo_utilizacao,
    finalidade: form.finalidade.trim(),
    destino: form.destino?.trim() || null,
    municipio: form.municipio?.trim() || null,
    solicitante: form.solicitante?.trim() || null,
    observacoes: form.observacoes?.trim() || null,
  };
}

export async function criarUtilizacaoExtra(form: UtilizacaoExtraForm): Promise<UtilizacaoExtra> {
  validar(form);
  const usuario = await getUsuarioAtual();
  const { data: userData } = await supabase.auth.getUser();

  const existentes = await listarUtilizacoesExtras({ data: form.data_utilizacao, veiculoId: form.veiculo_id });
  const c = detectarConflitoUtilizacaoExtra(form.veiculo_id, form.data_utilizacao, form.hora_saida, form.hora_retorno, null, existentes);
  if (c) throw new Error(mensagemConflitoExtra(c));

  const { data: ags } = await supabase
    .from("agendamentos")
    .select("veiculo_id, data_viagem, status, horario_saida, horario_retorno_previsto")
    .eq("veiculo_id", form.veiculo_id)
    .eq("data_viagem", form.data_utilizacao);
  const cv = detectarConflitoComViagens(form.veiculo_id, form.data_utilizacao, form.hora_saida, form.hora_retorno, ags ?? []);
  if (cv) throw new Error(`O veículo possui uma viagem de pacientes entre ${cv.saida} e ${cv.retorno}.`);

  const { data, error } = await supabase
    .from("utilizacoes_veiculo_extra")
    .insert({ ...payload(form), criado_por_user_id: userData.user?.id ?? null, criado_por_nome: usuario })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarUtilizacaoExtra(id: string, form: UtilizacaoExtraForm): Promise<UtilizacaoExtra> {
  validar(form);
  const existentes = await listarUtilizacoesExtras({ data: form.data_utilizacao, veiculoId: form.veiculo_id });
  const c = detectarConflitoUtilizacaoExtra(form.veiculo_id, form.data_utilizacao, form.hora_saida, form.hora_retorno, id, existentes);
  if (c) throw new Error(mensagemConflitoExtra(c));

  const { data: ags } = await supabase
    .from("agendamentos")
    .select("veiculo_id, data_viagem, status, horario_saida, horario_retorno_previsto")
    .eq("veiculo_id", form.veiculo_id)
    .eq("data_viagem", form.data_utilizacao);
  const cv = detectarConflitoComViagens(form.veiculo_id, form.data_utilizacao, form.hora_saida, form.hora_retorno, ags ?? []);
  if (cv) throw new Error(`O veículo possui uma viagem de pacientes entre ${cv.saida} e ${cv.retorno}.`);

  const { data, error } = await supabase
    .from("utilizacoes_veiculo_extra")
    .update(payload(form))
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Cancelamento preserva o registro (rastreabilidade) e libera o veículo. */
export async function cancelarUtilizacaoExtra(id: string, motivo?: string | null): Promise<UtilizacaoExtra> {
  const { data, error } = await supabase
    .from("utilizacoes_veiculo_extra")
    .update({ status: "cancelada", motivo_cancelamento: motivo?.trim() || null })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Indicadores separados: utilizações extras nunca contam como transporte de pacientes. */
export function indicadoresUtilizacoesExtras(lista: UtilizacaoExtra[]) {
  const ativas = lista.filter((u) => u.status !== "cancelada");
  const porTipo = new Map<string, number>();
  let minutos = 0;
  for (const u of ativas) {
    porTipo.set(u.tipo_utilizacao, (porTipo.get(u.tipo_utilizacao) ?? 0) + 1);
    const s = minutosDoHorario(u.hora_saida);
    const r = minutosDoHorario(u.hora_retorno);
    if (s !== null && r !== null && r > s) minutos += r - s;
  }
  return {
    total: ativas.length,
    canceladas: lista.length - ativas.length,
    horasEmUso: Math.round((minutos / 60) * 10) / 10,
    porTipo: [...porTipo.entries()].map(([tipo, total]) => ({ tipo, total })).sort((a, b) => b.total - a.total),
  };
}
