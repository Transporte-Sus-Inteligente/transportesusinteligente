import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type NotaInternaPaciente =
  Database["public"]["Tables"]["paciente_notas_internas"]["Row"];
export type NotaInternaPacienteInsert =
  Database["public"]["Tables"]["paciente_notas_internas"]["Insert"];
export type NotaInternaPacienteUpdate =
  Database["public"]["Tables"]["paciente_notas_internas"]["Update"];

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

/**
 * Notas internas — uso restrito a admin/logística (RLS aplica).
 * NÃO devem ser exibidas em comprovantes/PDF nem para marcação/atendente.
 */
export async function listarNotasInternasPaciente(
  pacienteId: string,
  incluirInativas = false,
): Promise<NotaInternaPaciente[]> {
  let q = supabase
    .from("paciente_notas_internas")
    .select("*")
    .eq("paciente_id", pacienteId)
    .order("created_at", { ascending: false });
  if (!incluirInativas) q = q.eq("ativo", true);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function criarNotaInternaPaciente(
  pacienteId: string,
  nota: string,
): Promise<NotaInternaPaciente> {
  const usuario = await getUsuarioAtual();
  const payload: NotaInternaPacienteInsert = {
    paciente_id: pacienteId,
    nota: nota.trim(),
    criado_por: usuario.id,
    criado_por_nome: usuario.nome,
  };
  const { data, error } = await supabase
    .from("paciente_notas_internas")
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarNotaInternaPaciente(
  id: string,
  dados: NotaInternaPacienteUpdate,
): Promise<NotaInternaPaciente> {
  const { data, error } = await supabase
    .from("paciente_notas_internas")
    .update(dados)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function inativarNotaInternaPaciente(id: string): Promise<void> {
  const { error } = await supabase
    .from("paciente_notas_internas")
    .update({ ativo: false })
    .eq("id", id);
  if (error) throw error;
}
