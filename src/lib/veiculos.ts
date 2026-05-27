import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getAcompanhantes, type Agendamento } from "./agendamentos";

export type Veiculo = Database["public"]["Tables"]["veiculos"]["Row"];
export type VeiculoInsert = Database["public"]["Tables"]["veiculos"]["Insert"];
export type VeiculoUpdate = Database["public"]["Tables"]["veiculos"]["Update"];

export type TipoVeiculo = "VAN" | "CARRO_PASSEIO";

export const CAPACIDADE_POR_TIPO: Record<TipoVeiculo, number> = {
  VAN: 16,
  CARRO_PASSEIO: 4,
};

export const TIPO_LABEL: Record<TipoVeiculo, string> = {
  VAN: "Van (16 lugares)",
  CARRO_PASSEIO: "Carro de passeio (4 lugares)",
};

export type Ocupacao = {
  capacidade: number;
  ocupados: number;
  restantes: number;
  lotado: boolean;
  alerta: "OK" | "POUCAS_VAGAS" | "LOTADO";
};

export function lugaresDeAgendamento(r: Pick<Agendamento, "acompanhantes">): number {
  return 1 + getAcompanhantes(r).length;
}

export function calcularOcupacao(
  veiculo: Pick<Veiculo, "capacidade">,
  agendamentosDoVeiculo: Agendamento[],
): Ocupacao {
  const ocupados = agendamentosDoVeiculo
    .filter((r) => r.status !== "Cancelado")
    .reduce((s, r) => s + lugaresDeAgendamento(r), 0);
  const restantes = Math.max(0, veiculo.capacidade - ocupados);
  const lotado = ocupados >= veiculo.capacidade;
  const alerta: Ocupacao["alerta"] = lotado ? "LOTADO" : restantes <= 5 ? "POUCAS_VAGAS" : "OK";
  return { capacidade: veiculo.capacidade, ocupados, restantes, lotado, alerta };
}

export async function listarVeiculos(): Promise<Veiculo[]> {
  const { data, error } = await supabase
    .from("veiculos")
    .select("*")
    .order("ativo", { ascending: false })
    .order("nome", { ascending: true });
  if (error) throw error;
  return data;
}

export async function criarVeiculo(input: Omit<VeiculoInsert, "capacidade"> & { tipo: TipoVeiculo }) {
  const payload: VeiculoInsert = {
    ...input,
    capacidade: CAPACIDADE_POR_TIPO[input.tipo],
    placa: input.placa.trim().toUpperCase(),
  };
  const { data, error } = await supabase.from("veiculos").insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarVeiculo(id: string, patch: VeiculoUpdate & { tipo?: TipoVeiculo }) {
  const finalPatch: VeiculoUpdate = { ...patch };
  if (patch.tipo) finalPatch.capacidade = CAPACIDADE_POR_TIPO[patch.tipo as TipoVeiculo];
  if (patch.placa) finalPatch.placa = patch.placa.trim().toUpperCase();
  const { data, error } = await supabase
    .from("veiculos").update(finalPatch).eq("id", id).select().single();
  if (error) throw error;
  return data;
}

export async function alternarAtivo(id: string, ativo: boolean) {
  return atualizarVeiculo(id, { ativo });
}

export async function removerVeiculo(id: string) {
  const { error } = await supabase.from("veiculos").delete().eq("id", id);
  if (error) throw error;
}
