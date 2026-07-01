/**
 * Etapa M.3 — CRUD de programações recorrentes de Hemodiálise.
 *
 * Este módulo cria SOMENTE os registros de programação (recorrência semanal
 * do paciente + clínica + veículo/motorista). Não gera agendamentos/sessões
 * ainda — isso ficará para a etapa M.4.
 *
 * Regras:
 *  - Nunca deletar fisicamente. Inativação usa `ativo = false`.
 *  - Respeita as políticas RLS de `programacoes_hemodialise`.
 *  - Registra `criado_por_user_id` (auth) e `criado_por` (nome do perfil).
 */

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ProgramacaoHemodialise = Database["public"]["Tables"]["programacoes_hemodialise"]["Row"];
export type ProgramacaoHemodialiseInsert = Database["public"]["Tables"]["programacoes_hemodialise"]["Insert"];
export type ProgramacaoHemodialiseUpdate = Database["public"]["Tables"]["programacoes_hemodialise"]["Update"];

export const MUNICIPIOS_HEMODIALISE = [
  "Barra do Piraí",
  "Valença",
  "Vassouras",
  "Volta Redonda",
] as const;
export type MunicipioHemodialise = typeof MUNICIPIOS_HEMODIALISE[number];

export function isMunicipioHemodialise(v: unknown): v is MunicipioHemodialise {
  return typeof v === "string" && (MUNICIPIOS_HEMODIALISE as readonly string[]).includes(v);
}

export const DIAS_SEMANA: { valor: number; curto: string; longo: string }[] = [
  { valor: 0, curto: "Dom", longo: "Domingo" },
  { valor: 1, curto: "Seg", longo: "Segunda" },
  { valor: 2, curto: "Ter", longo: "Terça" },
  { valor: 3, curto: "Qua", longo: "Quarta" },
  { valor: 4, curto: "Qui", longo: "Quinta" },
  { valor: 5, curto: "Sex", longo: "Sexta" },
  { valor: 6, curto: "Sáb", longo: "Sábado" },
];

export function formatarDiasSemana(dias: number[] | null | undefined): string {
  if (!dias?.length) return "—";
  return [...dias].sort((a, b) => a - b).map((d) => DIAS_SEMANA[d]?.curto ?? d).join(" · ");
}

async function contextoUsuario(): Promise<{ user_id: string | null; nome: string | null }> {
  const { data: u } = await supabase.auth.getUser();
  const user_id = u.user?.id ?? null;
  if (!user_id) return { user_id: null, nome: null };
  const { data: p } = await supabase.from("profiles").select("nome, email").eq("user_id", user_id).maybeSingle();
  return { user_id, nome: (p?.nome as string | null) ?? (p?.email as string | null) ?? null };
}

export async function listarProgramacoesHemodialise(): Promise<ProgramacaoHemodialise[]> {
  const { data, error } = await supabase
    .from("programacoes_hemodialise")
    .select("*")
    .order("ativo", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function buscarProgramacaoHemodialise(id: string): Promise<ProgramacaoHemodialise | null> {
  const { data, error } = await supabase
    .from("programacoes_hemodialise")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function criarProgramacaoHemodialise(
  dados: Omit<ProgramacaoHemodialiseInsert, "criado_por" | "criado_por_user_id">,
): Promise<ProgramacaoHemodialise> {
  const ctx = await contextoUsuario();
  const payload: ProgramacaoHemodialiseInsert = {
    ...dados,
    criado_por: ctx.nome,
    criado_por_user_id: ctx.user_id,
  };
  const { data, error } = await supabase
    .from("programacoes_hemodialise")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarProgramacaoHemodialise(
  id: string,
  dados: ProgramacaoHemodialiseUpdate,
): Promise<ProgramacaoHemodialise> {
  const { data, error } = await supabase
    .from("programacoes_hemodialise")
    .update(dados)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function inativarProgramacaoHemodialise(id: string): Promise<ProgramacaoHemodialise> {
  return atualizarProgramacaoHemodialise(id, { ativo: false });
}

export async function reativarProgramacaoHemodialise(id: string): Promise<ProgramacaoHemodialise> {
  return atualizarProgramacaoHemodialise(id, { ativo: true });
}
