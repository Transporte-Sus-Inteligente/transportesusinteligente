import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Motorista = Database["public"]["Tables"]["motoristas"]["Row"];
export type MotoristaInsert = Database["public"]["Tables"]["motoristas"]["Insert"];
export type MotoristaUpdate = Database["public"]["Tables"]["motoristas"]["Update"];

export function soDigitos(s?: string | null): string {
  return (s ?? "").replace(/\D/g, "");
}

export function formatarCPFMot(s?: string | null): string {
  const d = soDigitos(s).slice(0, 11);
  if (d.length !== 11) return s ?? "";
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export async function listarMotoristas(): Promise<Motorista[]> {
  const { data, error } = await supabase
    .from("motoristas")
    .select("*")
    .order("ativo", { ascending: false })
    .order("nome", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function criarMotorista(input: MotoristaInsert): Promise<Motorista> {
  const payload: MotoristaInsert = {
    ...input,
    nome: (input.nome ?? "").trim(),
    cpf: input.cpf ? soDigitos(input.cpf) || null : null,
    cnh: input.cnh ? input.cnh.trim() : null,
    telefone: input.telefone ? input.telefone.trim() : null,
    matricula: input.matricula ? String(input.matricula).trim() : null,
    observacoes: input.observacoes?.trim() || null,
    ativo: input.ativo ?? true,
  };
  if (!payload.nome) throw new Error("Nome do motorista é obrigatório.");
  const { data, error } = await supabase.from("motoristas").insert(payload).select().single();
  if (error) {
    if (error.code === "23505") throw new Error("Já existe um motorista cadastrado com este CPF.");
    throw error;
  }
  return data;
}

export async function atualizarMotorista(id: string, patch: MotoristaUpdate): Promise<Motorista> {
  const final: MotoristaUpdate = { ...patch };
  if (patch.nome !== undefined) final.nome = (patch.nome ?? "").trim();
  if (patch.cpf !== undefined) final.cpf = patch.cpf ? soDigitos(patch.cpf) || null : null;
  if (patch.cnh !== undefined) final.cnh = patch.cnh ? String(patch.cnh).trim() : null;
  if (patch.telefone !== undefined) final.telefone = patch.telefone ? String(patch.telefone).trim() : null;
  if (patch.matricula !== undefined) final.matricula = patch.matricula ? String(patch.matricula).trim() : null;
  if (patch.observacoes !== undefined) final.observacoes = patch.observacoes ? String(patch.observacoes).trim() : null;
  const { data, error } = await supabase.from("motoristas").update(final).eq("id", id).select().single();
  if (error) {
    if (error.code === "23505") throw new Error("Já existe um motorista cadastrado com este CPF.");
    throw error;
  }
  return data;
}

export async function alternarAtivoMotorista(id: string, ativo: boolean) {
  return atualizarMotorista(id, { ativo });
}

export async function motoristaTemViagens(id: string): Promise<boolean> {
  const { count, error } = await supabase
    .from("agendamentos")
    .select("id", { count: "exact", head: true })
    .eq("motorista_id", id);
  if (error) throw error;
  return (count ?? 0) > 0;
}

export async function excluirMotorista(id: string) {
  if (await motoristaTemViagens(id)) {
    throw new Error("Este motorista já foi vinculado a viagens. Inative em vez de excluir.");
  }
  const { error } = await supabase.from("motoristas").delete().eq("id", id);
  if (error) throw error;
}
