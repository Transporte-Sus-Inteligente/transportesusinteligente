import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ObservacaoPaciente =
  Database["public"]["Tables"]["observacoes_do_paciente"]["Row"];
export type ObservacaoPacienteInsert =
  Database["public"]["Tables"]["observacoes_do_paciente"]["Insert"];
export type ObservacaoPacienteUpdate =
  Database["public"]["Tables"]["observacoes_do_paciente"]["Update"];

async function getUsuarioAtual() {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { id: null as string | null, nome: "Sistema" };
  const { data: profile } = await supabase
    .from("profiles")
    .select("nome")
    .eq("user_id", user.id)
    .maybeSingle();
  return {
    id: user.id,
    nome: profile?.nome?.trim() || user.email || "Sistema",
  };
}

export async function listarObservacoesPaciente(
  pacienteId: string,
  incluirInativas = false,
): Promise<ObservacaoPaciente[]> {
  let q = supabase
    .from("observacoes_do_paciente")
    .select("*")
    .eq("paciente_id", pacienteId)
    .order("created_at", { ascending: false });
  if (!incluirInativas) q = q.eq("ativo", true);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function criarObservacaoPaciente(
  pacienteId: string,
  observacao: string,
  tipo: string = "geral",
  visibilidade: string = "equipe",
): Promise<ObservacaoPaciente> {
  const usuario = await getUsuarioAtual();
  const payload: ObservacaoPacienteInsert = {
    paciente_id: pacienteId,
    observacao: observacao.trim(),
    tipo_observacao: tipo,
    visibilidade,
    criado_por: usuario.id,
    criado_por_nome: usuario.nome,
  };
  const { data, error } = await supabase
    .from("observacoes_do_paciente")
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarObservacaoPaciente(
  id: string,
  dados: ObservacaoPacienteUpdate,
): Promise<ObservacaoPaciente> {
  const { data, error } = await supabase
    .from("observacoes_do_paciente")
    .update(dados)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function inativarObservacaoPaciente(id: string): Promise<void> {
  const { error } = await supabase
    .from("observacoes_do_paciente")
    .update({ ativo: false })
    .eq("id", id);
  if (error) throw error;
}
