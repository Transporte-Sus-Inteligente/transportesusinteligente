import { supabase } from "@/integrations/supabase/client";
import type { Agendamento, StatusAgendamento } from "@/lib/agendamentos";
import { normalizarCPF, type Paciente } from "@/lib/pacientes";

/**
 * Consulta histórica de agendamentos por paciente.
 * Somente leitura: nenhuma função deste módulo altera dados.
 */

const PAGE = 1000;

/**
 * Busca pacientes no backend por nome, CPF ou CNS.
 * Nunca carrega a base inteira: filtro e limite são aplicados no servidor.
 */
export async function pesquisarPacientesHistorico(termo: string, limite = 15): Promise<Paciente[]> {
  const t = termo.trim();
  if (t.length < 2) return [];

  const num = normalizarCPF(t);
  const filtros: string[] = [];
  if (num.length >= 3) {
    filtros.push(`cpf.ilike.%${num}%`);
    filtros.push(`cns.ilike.%${num}%`);
  }
  // Termos alfabéticos buscam por nome; termos numéricos também podem constar no nome.
  filtros.push(`nome.ilike.%${t}%`);

  const { data, error } = await supabase
    .from("pacientes")
    .select("*")
    .or(filtros.join(","))
    .order("nome", { ascending: true })
    .limit(limite);
  if (error) throw error;
  return data ?? [];
}

/**
 * Retorna TODOS os agendamentos do paciente (sem recorte de data), paginando
 * para contornar o limite de linhas do backend.
 */
export async function listarAgendamentosDoPaciente(
  paciente: Pick<Paciente, "id" | "cpf">,
): Promise<Agendamento[]> {
  const cpf = normalizarCPF(paciente.cpf);
  const filtro = cpf
    ? `paciente_id.eq.${paciente.id},cpf.eq.${cpf}`
    : `paciente_id.eq.${paciente.id}`;

  const todos: Agendamento[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("agendamentos")
      .select("*")
      .or(filtro)
      .order("data_viagem", { ascending: false })
      .order("horario_procedimento", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const lote = data ?? [];
    todos.push(...lote);
    if (lote.length < PAGE) break;
  }

  // Deduplica por id (o filtro OR pode trazer o mesmo registro por duas vias).
  const map = new Map<string, Agendamento>();
  for (const a of todos) map.set(a.id, a);
  return [...map.values()];
}

export type ResumoHistorico = {
  total: number;
  confirmados: number;
  faltas: number;
  cancelados: number;
  futuros: number;
};

export function resumirHistorico(rows: Agendamento[], hoje = new Date().toISOString().slice(0, 10)): ResumoHistorico {
  let confirmados = 0, faltas = 0, cancelados = 0, futuros = 0;
  for (const r of rows) {
    const s: StatusAgendamento = r.status;
    if (s === "Confirmado") confirmados++;
    if (s === "Faltou") faltas++;
    if (s === "Cancelado") cancelados++;
    if (r.data_viagem >= hoje && s !== "Cancelado" && s !== "Faltou" && s !== "Realizado") futuros++;
  }
  return { total: rows.length, confirmados, faltas, cancelados, futuros };
}

export type FiltrosHistorico = {
  de: string;
  ate: string;
  status: "" | StatusAgendamento;
  municipio: string;
  unidade: string;
  procedimento: string;
};

export const FILTROS_HISTORICO_VAZIOS: FiltrosHistorico = {
  de: "", ate: "", status: "", municipio: "", unidade: "", procedimento: "",
};

export function aplicarFiltrosHistorico(
  rows: Agendamento[],
  f: FiltrosHistorico,
  ordem: "recentes" | "antigos" = "recentes",
): Agendamento[] {
  const inc = (v: string | null, termo: string) =>
    !termo || (v ?? "").toLowerCase().includes(termo.trim().toLowerCase());

  const out = rows.filter((r) =>
    (!f.de || r.data_viagem >= f.de) &&
    (!f.ate || r.data_viagem <= f.ate) &&
    (!f.status || r.status === f.status) &&
    inc(r.municipio_destino, f.municipio) &&
    inc(r.unidade_destino, f.unidade) &&
    inc(r.procedimento, f.procedimento),
  );

  out.sort((a, b) => {
    const k = a.data_viagem.localeCompare(b.data_viagem) ||
      (a.horario_procedimento ?? "").localeCompare(b.horario_procedimento ?? "");
    return ordem === "recentes" ? -k : k;
  });
  return out;
}

export function formatarDataBR(iso?: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}
