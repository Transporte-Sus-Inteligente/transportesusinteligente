import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getAcompanhantes, type Agendamento } from "./agendamentos";

export type Veiculo = Database["public"]["Tables"]["veiculos"]["Row"];
export type VeiculoInsert = Database["public"]["Tables"]["veiculos"]["Insert"];
export type VeiculoUpdate = Database["public"]["Tables"]["veiculos"]["Update"];

export type TipoVeiculo =
  | "VAN"
  | "CARRO_PASSEIO"
  | "AMBULANCIA"
  | "ONIBUS"
  | "MICRO_ONIBUS"
  | "CARRO_ASSISTENCIA"
  | "CARRO_SUBSTITUTO";

export const CAPACIDADE_POR_TIPO: Record<TipoVeiculo, number> = {
  VAN: 16,
  CARRO_PASSEIO: 4,
  AMBULANCIA: 2,
  ONIBUS: 44,
  MICRO_ONIBUS: 24,
  CARRO_ASSISTENCIA: 4,
  CARRO_SUBSTITUTO: 4,
};

export const TIPO_LABEL: Record<TipoVeiculo, string> = {
  VAN: "Van (16 lugares)",
  CARRO_PASSEIO: "Carro de passeio (4 lugares)",
  AMBULANCIA: "Ambulância (2 lugares)",
  ONIBUS: "Ônibus (44 lugares)",
  MICRO_ONIBUS: "Micro-ônibus (24 lugares)",
  CARRO_ASSISTENCIA: "Carro da Assistência (4 lugares)",
  CARRO_SUBSTITUTO: "Carro substituto (4 lugares)",
};

export const TIPOS: TipoVeiculo[] = ["VAN", "CARRO_PASSEIO", "AMBULANCIA", "ONIBUS", "MICRO_ONIBUS", "CARRO_ASSISTENCIA", "CARRO_SUBSTITUTO"];

/** Tipos considerados "carro de passeio" para fins de restrição operacional.
 *  Ambulância/van/micro/ônibus NÃO entram, mesmo com poucos lugares. */
export const TIPOS_CARRO_PASSEIO: TipoVeiculo[] = ["CARRO_PASSEIO", "CARRO_ASSISTENCIA", "CARRO_SUBSTITUTO"];

export function isCarroPasseio(tipo: string | null | undefined): boolean {
  return TIPOS_CARRO_PASSEIO.includes(String(tipo ?? "") as TipoVeiculo);
}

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

function minutosDoHorario(t: string | null | undefined): number | null {
  const raw = String(t ?? "").trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/** Verifica se há sobreposição de horário (saída → retorno) com OUTRA viagem do mesmo veículo no mesmo dia.
 *  IMPORTANTE: agendamentos com o MESMO período exato (saída e retorno idênticos) pertencem à MESMA viagem
 *  e NÃO são considerados conflito — devem ser anexados à viagem existente. Só bloqueia quando o usuário
 *  estiver criando uma NOVA viagem com intervalo diferente que se sobreponha. */
export function detectarConflitoHorario(
  veiculoId: string,
  data: string,
  saida: string | null | undefined,
  retorno: string | null | undefined,
  ignorarId: string | null,
  agendamentos: Agendamento[],
): Agendamento | null {
  const s = minutosDoHorario(saida);
  const r = minutosDoHorario(retorno);
  if (s === null || r === null) return null;
  for (const a of agendamentos) {
    if (a.veiculo_id !== veiculoId) continue;
    if (a.data_viagem !== data) continue;
    if (a.status === "Cancelado") continue;
    if (ignorarId && a.id === ignorarId) continue;
    if (!a.horario_saida || !a.horario_retorno_previsto) continue;
    const as = minutosDoHorario(a.horario_saida);
    const ar = minutosDoHorario(a.horario_retorno_previsto);
    if (as === null || ar === null) continue;
    // Mesma viagem (período idêntico) → não é conflito, é anexação.
    if (as === s && ar === r) continue;
    // Sobreposição real: períodos diferentes que se cruzam.
    if (as < r && s < ar) return a;
  }
  return null;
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
