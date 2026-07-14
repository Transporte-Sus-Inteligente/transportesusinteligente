import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Agendamento = Database["public"]["Tables"]["agendamentos"]["Row"];
export type AgendamentoInsert = Database["public"]["Tables"]["agendamentos"]["Insert"];
export type AgendamentoUpdate = Database["public"]["Tables"]["agendamentos"]["Update"];
export type StatusAgendamento = Database["public"]["Enums"]["agendamento_status"];

export type Acompanhante = {
  nome: string;
  cpf?: string;
  telefone?: string;
  vinculo?: string;
  observacao?: string;
};

export type ContatoEmergencia = {
  nome: string;
  telefone: string;
  vinculo?: string;
};

export const STATUS_LIST: StatusAgendamento[] = [
  "Agendado", "Confirmado", "Realizado", "Faltou", "Cancelado", "Sem contato",
];

export const RACA_COR_LIST = ["BRANCA", "PRETA", "PARDA", "AMARELA", "CAUCASIANO"] as const;
export type RacaCor = typeof RACA_COR_LIST[number];

export function calcularIdade(dataNasc?: string | null): number | null {
  if (!dataNasc) return null;
  const nasc = new Date(dataNasc);
  if (isNaN(nasc.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade >= 0 ? idade : null;
}

export function getAcompanhantes(r: Pick<Agendamento, "acompanhantes">): Acompanhante[] {
  const arr = (r.acompanhantes as unknown) as Acompanhante[] | null;
  return Array.isArray(arr) ? arr.filter((a) => a && typeof a === "object") : [];
}

export function getAcompanhantesPreenchidos(r: Pick<Agendamento, "acompanhantes">): Acompanhante[] {
  return getAcompanhantes(r).filter((a) => (a.nome ?? "").trim());
}

/** Quantidade total prevista de acompanhantes (identificados + pendentes). */
export function getQuantidadeAcompanhantes(r: Pick<Agendamento, "acompanhantes">): number {
  return getAcompanhantes(r).length;
}

/** Situação da identificação dos acompanhantes previstos. */
export function getStatusIdentificacaoAcompanhantes(r: Pick<Agendamento, "acompanhantes">): {
  total: number;
  identificados: number;
  pendentes: number;
  label: string;
} {
  const total = getQuantidadeAcompanhantes(r);
  const identificados = getAcompanhantesPreenchidos(r).length;
  const pendentes = total - identificados;
  let label: string;
  if (total === 0) label = "Sem acompanhante";
  else if (identificados === total) label = `Acompanhantes identificados (${total}/${total})`;
  else if (identificados === 0) label = `${total} acompanhante(s) pendente(s) de identificação`;
  else label = `${identificados} de ${total} acompanhante(s) identificado(s)`;
  return { total, identificados, pendentes, label };
}

/** Redimensiona a lista de acompanhantes preservando entradas já identificadas.
 *  - Aumentar: acrescenta placeholders vazios ao final.
 *  - Reduzir: remove primeiro placeholders vazios; depois, se ainda faltar,
 *    remove do fim (o chamador deve ter pedido confirmação antes).
 */
export function ajustarQuantidadeAcompanhantes(
  atual: Acompanhante[],
  novaQtd: number,
): Acompanhante[] {
  const qtd = Math.max(0, Math.floor(novaQtd));
  const lista = [...atual];
  if (qtd === lista.length) return lista;
  if (qtd > lista.length) {
    while (lista.length < qtd) lista.push({ nome: "", cpf: "" });
    return lista;
  }
  const remover = lista.length - qtd;
  let removidos = 0;
  for (let i = lista.length - 1; i >= 0 && removidos < remover; i--) {
    if (!(lista[i].nome ?? "").trim() && !(lista[i].cpf ?? "").trim()) {
      lista.splice(i, 1);
      removidos++;
    }
  }
  while (lista.length > qtd) lista.pop();
  return lista;
}

export function getContatoEmergencia(r: Pick<Agendamento, "contato_emergencia">): ContatoEmergencia | null {
  const c = r.contato_emergencia as unknown as ContatoEmergencia | null;
  return c && c.nome ? c : null;
}

export async function getUsuarioAtual(): Promise<string> {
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

/** @deprecated Atribuição via localStorage é insegura. Use getUsuarioAtual(). */
export function getUsuario(): string {
  return "Sistema";
}

/** @deprecated No-op preservado por compatibilidade. */
export function setUsuario(_nome: string) {
  // Identidade vem da sessão autenticada; este método não persiste mais nada.
}

/**
 * Lista agendamentos do fluxo INTERMUNICIPAL (transporte longo já existente).
 *
 * Etapa L.1: o filtro `tipo_transporte = 'intermunicipal'` garante que as
 * telas atuais (/novo, /viagens, /relatorio, /agenda, /base, /index,
 * /atendimento, /veiculos) sigam mostrando exatamente o que mostravam antes
 * do módulo municipal existir. O fluxo municipal (futuro) deve chamar
 * `listarAgendamentosPorTipo('municipal')`.
 */
export async function listarAgendamentos() {
  return listarAgendamentosPorTipo("intermunicipal");
}

export async function listarAgendamentosPorTipo(
  tipo: "intermunicipal" | "municipal" | "hemodialise" | "todos",
) {
  let q = supabase
    .from("agendamentos")
    .select("*")
    .order("data_viagem", { ascending: true })
    .order("horario_procedimento", { ascending: true });
  if (tipo !== "todos") q = q.eq("tipo_transporte", tipo);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

export async function criarAgendamento(input: AgendamentoInsert) {
  const usuario = await getUsuarioAtual();
  const idade = calcularIdade(input.data_nascimento);
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id ?? null;
  const payload = {
    ...input,
    idade: idade ?? input.idade ?? null,
    criado_por: usuario,
    atualizado_por: usuario,
    criado_por_user_id: userId,
  };

  // dedup por CPF + data + unidade + horário
  const { data: dup } = await supabase
    .from("agendamentos")
    .select("id")
    .eq("cpf", payload.cpf!)
    .eq("data_viagem", payload.data_viagem!)
    .eq("unidade_destino", payload.unidade_destino!)
    .eq("horario_procedimento", payload.horario_procedimento!)
    .neq("status", "Cancelado");
  if (dup && dup.length > 0) {
    throw new Error("Já existe um agendamento ativo para este CPF nesse horário/unidade.");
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
  const usuario = await getUsuarioAtual();
  const { data: anterior } = await supabase
    .from("agendamentos").select("*").eq("id", id).single();

  const finalPatch: AgendamentoUpdate = { ...patch, atualizado_por: usuario };
  if (patch.data_nascimento !== undefined) {
    finalPatch.idade = calcularIdade(patch.data_nascimento);
  }

  const { data, error } = await supabase
    .from("agendamentos")
    .update(finalPatch)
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
