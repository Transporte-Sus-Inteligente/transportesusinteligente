import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ComorbidadeRow = Database["public"]["Tables"]["paciente_comorbidades"]["Row"];
export type ComorbidadeInsert = Database["public"]["Tables"]["paciente_comorbidades"]["Insert"];

export async function listarComorbidades(pacienteId: string): Promise<ComorbidadeRow[]> {
  const { data, error } = await supabase
    .from("paciente_comorbidades")
    .select("*")
    .eq("paciente_id", pacienteId)
    .order("data_inicio", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

async function getUsuarioNome(): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return "Sistema";
  const { data: profile } = await supabase
    .from("profiles")
    .select("nome")
    .eq("user_id", user.id)
    .maybeSingle();
  return profile?.nome?.trim() || user.email || "Sistema";
}

export async function registrarComorbidade(input: {
  paciente_id: string;
  descricao: string;
  data_inicio?: string | null;
  observacao?: string | null;
}): Promise<ComorbidadeRow> {
  const { data: userData } = await supabase.auth.getUser();
  const payload: ComorbidadeInsert = {
    paciente_id: input.paciente_id,
    descricao: input.descricao.trim(),
    data_inicio: input.data_inicio || new Date().toISOString().slice(0, 10),
    observacao: input.observacao || null,
    registrado_por_user_id: userData.user?.id ?? null,
    registrado_por_nome: await getUsuarioNome(),
  };
  const { data, error } = await supabase
    .from("paciente_comorbidades")
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function encerrarComorbidade(id: string, motivo?: string, dataFim?: string) {
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("paciente_comorbidades")
    .update({
      data_fim: dataFim || new Date().toISOString().slice(0, 10),
      motivo_encerramento: motivo || null,
      encerrado_por_user_id: userData.user?.id ?? null,
      encerrado_por_nome: await getUsuarioNome(),
    })
    .eq("id", id);
  if (error) throw error;
}

export async function reabrirComorbidade(id: string) {
  const { error } = await supabase
    .from("paciente_comorbidades")
    .update({
      data_fim: null,
      motivo_encerramento: null,
      encerrado_por_user_id: null,
      encerrado_por_nome: null,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function excluirComorbidade(id: string) {
  const { error } = await supabase.from("paciente_comorbidades").delete().eq("id", id);
  if (error) throw error;
}
