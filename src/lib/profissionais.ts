import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Profissional =
  Database["public"]["Tables"]["profissionais"]["Row"];
export type ProfissionalInsert =
  Database["public"]["Tables"]["profissionais"]["Insert"];
export type ProfissionalUpdate =
  Database["public"]["Tables"]["profissionais"]["Update"];

/**
 * Cadastro administrativo de profissionais da equipe.
 * NÃO substitui motoristas (tabela própria) nem usuários autenticados (profiles).
 * Escrita restrita a administradores (RLS aplica).
 */
export async function listarProfissionais(
  incluirInativos = false,
): Promise<Profissional[]> {
  let q = supabase
    .from("profissionais")
    .select("*")
    .order("nome", { ascending: true });
  if (!incluirInativos) q = q.eq("ativo", true);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function criarProfissional(
  dados: Omit<ProfissionalInsert, "criado_por">,
): Promise<Profissional> {
  const { data: userData } = await supabase.auth.getUser();
  const payload: ProfissionalInsert = {
    ...dados,
    nome: dados.nome.trim(),
    cpf: dados.cpf?.trim() || null,
    email: dados.email?.trim() || null,
    telefone: dados.telefone?.trim() || null,
    cargo: dados.cargo?.trim() || null,
    perfil_acesso: dados.perfil_acesso?.trim() || null,
    criado_por: userData.user?.id ?? null,
  };
  const { data, error } = await supabase
    .from("profissionais")
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarProfissional(
  id: string,
  dados: ProfissionalUpdate,
): Promise<Profissional> {
  const { data, error } = await supabase
    .from("profissionais")
    .update(dados)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function inativarProfissional(id: string): Promise<void> {
  const { error } = await supabase
    .from("profissionais")
    .update({ ativo: false })
    .eq("id", id);
  if (error) throw error;
}
