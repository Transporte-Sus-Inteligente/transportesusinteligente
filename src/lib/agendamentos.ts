import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Agendamento = Database["public"]["Tables"]["agendamentos"]["Row"];
export type AgendamentoInsert = Database["public"]["Tables"]["agendamentos"]["Insert"];
export type AgendamentoUpdate = Database["public"]["Tables"]["agendamentos"]["Update"];
export type StatusAgendamento = Database["public"]["Enums"]["agendamento_status"];

export const STATUS_LIST: StatusAgendamento[] = [
  "Agendado", "Confirmado", "Realizado", "Faltou", "Cancelado",
];

export function getUsuario(): string {
  if (typeof window === "undefined") return "Sistema";
  return localStorage.getItem("usuario_responsavel") || "Sistema";
}

export function setUsuario(nome: string) {
  localStorage.setItem("usuario_responsavel", nome);
}

export async function listarAgendamentos() {
  const { data, error } = await supabase
    .from("agendamentos")
    .select("*")
    .order("data_viagem", { ascending: true })
    .order("horario_procedimento", { ascending: true });
  if (error) throw error;
  return data;
}

export async function criarAgendamento(input: AgendamentoInsert) {
  const usuario = getUsuario();
  const payload = { ...input, criado_por: usuario, atualizado_por: usuario };

  // checa duplicidade
  const { data: dup } = await supabase
    .from("agendamentos")
    .select("id, cns, cpf")
    .eq("data_viagem", payload.data_viagem!)
    .eq("unidade_destino", payload.unidade_destino!)
    .eq("horario_procedimento", payload.horario_procedimento!)
    .neq("status", "Cancelado");
  if (dup?.some((d) => d.cns === payload.cns || d.cpf === payload.cpf)) {
    throw new Error("Já existe um agendamento ativo para este paciente nesse horário/unidade.");
  }

  const { data, error } = await supabase
    .from("agendamentos")
    .insert(payload)
    .select()
    .single();
  if (error) throw error;

  await supabase.from("historico_alteracoes").insert({
    agendamento_id: data.id,
    usuario_responsavel: usuario,
    acao: "Criação",
    dados_novos: data as never,
  });

  return data;
}

export async function atualizarAgendamento(id: string, patch: AgendamentoUpdate) {
  const usuario = getUsuario();
  const { data: anterior } = await supabase
    .from("agendamentos").select("*").eq("id", id).single();

  const { data, error } = await supabase
    .from("agendamentos")
    .update({ ...patch, atualizado_por: usuario })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;

  await supabase.from("historico_alteracoes").insert({
    agendamento_id: id,
    usuario_responsavel: usuario,
    acao: patch.status === "Cancelado" ? "Cancelamento" : "Edição",
    dados_anteriores: anterior as never,
    dados_novos: data as never,
  });
  return data;
}

export async function cancelarAgendamento(id: string, motivo?: string) {
  return atualizarAgendamento(id, {
    status: "Cancelado",
    observacoes: motivo ? `[CANCELADO] ${motivo}` : undefined,
  });
}

export async function listarHistorico(agendamentoId: string) {
  const { data, error } = await supabase
    .from("historico_alteracoes")
    .select("*")
    .eq("agendamento_id", agendamentoId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
