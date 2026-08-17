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
  // 50 passageiros. O motorista NÃO entra na capacidade.
  ONIBUS: 50,
  MICRO_ONIBUS: 24,
  CARRO_ASSISTENCIA: 4,
  CARRO_SUBSTITUTO: 4,
};

export const TIPO_LABEL: Record<TipoVeiculo, string> = {
  VAN: "Van (16 lugares)",
  CARRO_PASSEIO: "Carro de passeio (4 lugares)",
  AMBULANCIA: "Ambulância (2 lugares)",
  ONIBUS: "Ônibus (50 lugares)",
  MICRO_ONIBUS: "Micro-ônibus (24 lugares)",
  CARRO_ASSISTENCIA: "Carro da Assistência (4 lugares)",
  CARRO_SUBSTITUTO: "Carro substituto (4 lugares)",
};


export const TIPOS: TipoVeiculo[] = ["VAN", "CARRO_PASSEIO", "AMBULANCIA", "ONIBUS", "MICRO_ONIBUS", "CARRO_ASSISTENCIA", "CARRO_SUBSTITUTO"];

/** Regra central de obrigatoriedade de motorista da Secretaria.
 *  Ônibus e Micro-ônibus utilizam motorista externo fornecido com o veículo. */
export function motoristaEhObrigatorio(tipo: string | null | undefined): boolean {
  const t = String(tipo ?? "") as TipoVeiculo;
  if (t === "ONIBUS" || t === "MICRO_ONIBUS") return false;
  return true;
}

/** Veículos que operam com motorista externo (fornecido junto com o veículo).
 *  Nestes casos `motorista_id` permanece NULL e a interface exibe "Motorista externo". */
export function usaMotoristaExterno(tipo: string | null | undefined): boolean {
  return !motoristaEhObrigatorio(tipo);
}

/** Rótulo padrão para seletores: "NOME — N passageiros" (ou ocupação, quando informada). */
export function rotuloCapacidadeVeiculo(
  v: Pick<Veiculo, "nome" | "capacidade">,
  ocupados?: number,
): string {
  if (typeof ocupados === "number") return `${v.nome} — ${ocupados}/${v.capacidade} ocupados`;
  return `${v.nome} — ${v.capacidade} passageiros`;
}



/** Tipos considerados "carro de passeio" para fins de restrição operacional.
 *  Ambulância/van/micro/ônibus NÃO entram, mesmo com poucos lugares. */
export const TIPOS_CARRO_PASSEIO: TipoVeiculo[] = ["CARRO_PASSEIO", "CARRO_ASSISTENCIA", "CARRO_SUBSTITUTO"];
export const TIPOS_AMBULANCIA: TipoVeiculo[] = ["AMBULANCIA"];

export function isCarroPasseio(tipo: string | null | undefined): boolean {
  return TIPOS_CARRO_PASSEIO.includes(String(tipo ?? "") as TipoVeiculo);
}
export function isAmbulancia(tipo: string | null | undefined): boolean {
  return TIPOS_AMBULANCIA.includes(String(tipo ?? "") as TipoVeiculo);
}

/** Restrição operacional cadastrada no agendamento. Fonte única de verdade. */
export type RestricaoVeiculo =
  | "sem_restricao"
  | "carro_passeio"
  | "ambulancia"
  | "carro_passeio_ou_ambulancia";

export const RESTRICAO_VEICULO_LABEL: Record<RestricaoVeiculo, string> = {
  sem_restricao: "Sem restrição",
  carro_passeio: "Prioridade: carro de passeio",
  ambulancia: "Ambulância",
  carro_passeio_ou_ambulancia: "Carro de passeio ou ambulância",
};

export const RESTRICAO_VEICULO_BADGE: Record<RestricaoVeiculo, string> = {
  sem_restricao: "",
  carro_passeio: "Prioridade: carro de passeio",
  ambulancia: "Ambulância obrigatória",
  carro_passeio_ou_ambulancia: "Passeio ou ambulância",
};

export function getRestricaoVeiculo(r: { restricao_veiculo?: string | null }): RestricaoVeiculo {
  const v = String(r.restricao_veiculo ?? "sem_restricao");
  if (v === "carro_passeio" || v === "ambulancia" || v === "carro_passeio_ou_ambulancia") return v;
  return "sem_restricao";
}

/** Retorna o conjunto de tipos de veículo aceitos por uma restrição. `null` = sem limite. */
export function tiposPermitidosPorRestricao(r: RestricaoVeiculo): Set<TipoVeiculo> | null {
  if (r === "sem_restricao") return null;
  if (r === "carro_passeio") return new Set(TIPOS_CARRO_PASSEIO);
  if (r === "ambulancia") return new Set(TIPOS_AMBULANCIA);
  return new Set([...TIPOS_CARRO_PASSEIO, ...TIPOS_AMBULANCIA]);
}

export function veiculoCompativelComRestricao(
  tipo: string | null | undefined,
  r: RestricaoVeiculo,
): boolean {
  const permitidos = tiposPermitidosPorRestricao(r);
  if (!permitidos) return true;
  return permitidos.has(String(tipo ?? "") as TipoVeiculo);
}

/** `carro_passeio` é PRIORIDADE operacional, não obrigação: nunca bloqueia a atribuição. */
export function restricaoEhPrioridade(r: RestricaoVeiculo): boolean {
  return r === "carro_passeio";
}

/** Restrições que continuam bloqueando veículos incompatíveis. */
export function restricaoEhObrigatoria(r: RestricaoVeiculo): boolean {
  return r === "ambulancia" || r === "carro_passeio_ou_ambulancia";
}

/** Regra objetiva de bloqueio (ignora a prioridade de carro de passeio). */
export function veiculoBloqueadoPorRestricao(
  tipo: string | null | undefined,
  r: RestricaoVeiculo,
): boolean {
  if (!restricaoEhObrigatoria(r)) return false;
  return !veiculoCompativelComRestricao(tipo, r);
}

/** Prioridade de carro de passeio existente e NÃO atendida pelo veículo escolhido. */
export function prioridadeNaoAtendida(
  tipo: string | null | undefined,
  r: RestricaoVeiculo,
): boolean {
  if (!restricaoEhPrioridade(r)) return false;
  if (!tipo) return false;
  return !isCarroPasseio(tipo);
}

/** Interseção considerando SOMENTE as restrições obrigatórias (prioridade não gera incompatibilidade). */
export function intersecaoRestricoesObrigatorias(lista: RestricaoVeiculo[]) {
  return intersecaoRestricoes(lista.filter(restricaoEhObrigatoria));
}

/** Interseção das restrições de vários agendamentos. Retorna `null` quando incompatíveis. */
export function intersecaoRestricoes(lista: RestricaoVeiculo[]): {
  restricao: RestricaoVeiculo;
  permitidos: Set<TipoVeiculo> | null;
  incompativel: boolean;
} {
  let permitidos: Set<TipoVeiculo> | null = null;
  for (const r of lista) {
    const set = tiposPermitidosPorRestricao(r);
    if (!set) continue;
    if (permitidos === null) { permitidos = new Set(set); continue; }
    const novo = new Set<TipoVeiculo>();
    for (const t of permitidos) if (set.has(t)) novo.add(t);
    permitidos = novo;
  }
  if (permitidos === null) {
    return { restricao: "sem_restricao", permitidos: null, incompativel: false };
  }
  if (permitidos.size === 0) {
    return { restricao: "sem_restricao", permitidos, incompativel: true };
  }
  const temPasseio = [...permitidos].some((t) => TIPOS_CARRO_PASSEIO.includes(t));
  const temAmb = [...permitidos].some((t) => TIPOS_AMBULANCIA.includes(t));
  let restricao: RestricaoVeiculo = "sem_restricao";
  if (temPasseio && temAmb) restricao = "carro_passeio_ou_ambulancia";
  else if (temPasseio) restricao = "carro_passeio";
  else if (temAmb) restricao = "ambulancia";
  return { restricao, permitidos, incompativel: false };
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

/** Classificação central agendamento × veículo.
 *  `recomendado` = atende a prioridade; `permitido` = válido (prioridade não atendida);
 *  `bloqueado` = viola restrição obrigatória (ambulância / passeio ou ambulância). */
export type CompatibilidadeVeiculo = "recomendado" | "permitido" | "bloqueado";

export function classificarVeiculoParaRestricao(
  tipo: string | null | undefined,
  r: RestricaoVeiculo,
): CompatibilidadeVeiculo {
  if (veiculoBloqueadoPorRestricao(tipo, r)) return "bloqueado";
  if (restricaoEhPrioridade(r)) return isCarroPasseio(tipo) ? "recomendado" : "permitido";
  if (r !== "sem_restricao" && veiculoCompativelComRestricao(tipo, r)) return "recomendado";
  return "permitido";
}
