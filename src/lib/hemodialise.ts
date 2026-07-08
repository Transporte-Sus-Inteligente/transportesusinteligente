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
import { upsertTrechoHemodialise } from "./hemodialiseTrechos";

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

/* =========================================================================
 * Etapa M.4 — Gerador de TRANSPORTES de hemodiálise.
 *
 * Regra: NÃO agenda a hemodiálise clínica. Gera apenas o transporte
 * sanitário (agendamentos.tipo_transporte = 'hemodialise') a partir das
 * programações recorrentes já cadastradas.
 * =======================================================================*/

export type SituacaoPreviaHemodialise =
  | "pronto"
  | "ja_existe"
  | "conflito_veiculo"
  | "sem_veiculo"
  | "inativa"
  | "fora_vigencia";

export type PreviaTransporteHemodialise = {
  key: string;
  programacao_id: string;
  paciente_id: string;
  paciente_nome: string;
  cpf: string | null;
  telefone: string | null;
  data: string;
  dia_semana: number;
  horario_sessao: string;
  horario_saida: string | null;
  horario_retorno: string | null;
  municipio: string;
  unidade_clinica: string | null;
  unidade_saude_id: string | null;
  veiculo_id: string | null;
  veiculo_label: string | null;
  motorista_id: string | null;
  motorista_nome: string | null;
  motorista_telefone: string | null;
  acompanhante_json: unknown | null;
  observacoes_programacao: string | null;
  situacao: SituacaoPreviaHemodialise;
  motivo: string | null;
  agendamento_existente_id: string | null;
};

export type PreviaFiltro = {
  inicio: string;
  fim: string;
  municipio?: string | null;
  paciente_id?: string | null;
  incluir_inativas?: boolean;
};

type MinPaciente = { id: string; nome: string; cpf: string | null; telefone: string | null };
type MinVeiculo = { id: string; nome: string; placa: string };
type MinMotorista = { id: string; nome: string; telefone: string | null };

function toMin(t: string | null | undefined): number | null {
  const m = String(t ?? "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]); const mi = Number(m[2]);
  return Number.isFinite(h) && Number.isFinite(mi) ? h * 60 + mi : null;
}

function eachDate(inicio: string, fim: string): string[] {
  const out: string[] = [];
  const [yi, mi, di] = inicio.split("-").map(Number);
  const [yf, mf, df] = fim.split("-").map(Number);
  const start = new Date(Date.UTC(yi, mi - 1, di));
  const end = new Date(Date.UTC(yf, mf - 1, df));
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return out;
  const cur = new Date(start);
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function dowFromISO(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export async function preverTransportesHemodialise(
  filtro: PreviaFiltro,
): Promise<PreviaTransporteHemodialise[]> {
  const datas = eachDate(filtro.inicio, filtro.fim);
  if (datas.length === 0) return [];

  let q = supabase.from("programacoes_hemodialise").select("*");
  if (!filtro.incluir_inativas) q = q.eq("ativo", true);
  if (filtro.municipio) q = q.eq("municipio_clinica", filtro.municipio);
  if (filtro.paciente_id) q = q.eq("paciente_id", filtro.paciente_id);
  const { data: progs, error: pe } = await q;
  if (pe) throw pe;
  if (!progs?.length) return [];

  const pacIds = [...new Set(progs.map((p) => p.paciente_id))];
  const vIds = [...new Set(progs.map((p) => p.veiculo_id).filter(Boolean) as string[])];
  const mIds = [...new Set(progs.map((p) => p.motorista_id).filter(Boolean) as string[])];

  const [{ data: pacs }, { data: veis }, { data: mots }] = await Promise.all([
    supabase.from("pacientes").select("id, nome, cpf, telefone").in("id", pacIds),
    vIds.length
      ? supabase.from("veiculos").select("id, nome, placa").in("id", vIds)
      : Promise.resolve({ data: [] as MinVeiculo[] }),
    mIds.length
      ? supabase.from("motoristas").select("id, nome, telefone").in("id", mIds)
      : Promise.resolve({ data: [] as MinMotorista[] }),
  ]);
  const pacMap = new Map<string, MinPaciente>(((pacs as MinPaciente[]) ?? []).map((p) => [p.id, p]));
  const veiMap = new Map<string, MinVeiculo>(((veis as MinVeiculo[]) ?? []).map((v) => [v.id, v]));
  const motMap = new Map<string, MinMotorista>(((mots as MinMotorista[]) ?? []).map((m) => [m.id, m]));

  const { data: exist, error: ee } = await supabase
    .from("agendamentos")
    .select("id, veiculo_id, data_viagem, horario_saida, horario_retorno_previsto, horario_procedimento, status, programacao_hemodialise_id, tipo_transporte")
    .gte("data_viagem", filtro.inicio)
    .lte("data_viagem", filtro.fim)
    .neq("status", "Cancelado");
  if (ee) throw ee;

  const dupKey = (progId: string, data: string, hora: string) =>
    `${progId}|${data}|${hora.slice(0, 5)}`;
  const dupMap = new Map<string, string>();
  for (const a of exist ?? []) {
    if (a.tipo_transporte !== "hemodialise" || !a.programacao_hemodialise_id) continue;
    dupMap.set(dupKey(a.programacao_hemodialise_id, a.data_viagem, a.horario_procedimento), a.id);
  }

  const previas: PreviaTransporteHemodialise[] = [];

  for (const prog of progs) {
    const pac = pacMap.get(prog.paciente_id);
    const nome = pac?.nome ?? "(paciente removido)";
    const vei = prog.veiculo_id ? veiMap.get(prog.veiculo_id) ?? null : null;
    const mot = prog.motorista_id ? motMap.get(prog.motorista_id) ?? null : null;
    const veiLabel = vei ? `${vei.nome} · ${vei.placa}` : null;

    for (const data of datas) {
      const dow = dowFromISO(data);
      if (!(prog.dias_semana ?? []).includes(dow)) continue;

      const foraVigencia =
        (prog.data_inicio && data < prog.data_inicio) ||
        (prog.data_fim && data > prog.data_fim);
      if (foraVigencia) continue;

      let situacao: SituacaoPreviaHemodialise = "pronto";
      let motivo: string | null = null;
      let agExistId: string | null = null;

      if (!prog.ativo) { situacao = "inativa"; motivo = "Programação inativa"; }

      const kDup = dupKey(prog.id, data, prog.horario_sessao);
      const jaExiste = dupMap.get(kDup);
      if (jaExiste) {
        situacao = "ja_existe";
        motivo = "Transporte já gerado para esta programação/data/horário";
        agExistId = jaExiste;
      }

      if (situacao === "pronto" && prog.veiculo_id && prog.horario_saida && prog.horario_retorno_previsto) {
        const s = toMin(prog.horario_saida);
        const r = toMin(prog.horario_retorno_previsto);
        if (s !== null && r !== null) {
          for (const a of exist ?? []) {
            if (a.veiculo_id !== prog.veiculo_id) continue;
            if (a.data_viagem !== data) continue;
            if (!a.horario_saida || !a.horario_retorno_previsto) continue;
            const as = toMin(a.horario_saida);
            const ar = toMin(a.horario_retorno_previsto);
            if (as === null || ar === null) continue;
            if (as === s && ar === r) continue;
            if (as < r && s < ar) {
              situacao = "conflito_veiculo";
              motivo = `Conflito com viagem existente (${a.horario_saida}–${a.horario_retorno_previsto})`;
              break;
            }
          }
        }
      }

      if (situacao === "pronto" && !prog.veiculo_id) {
        situacao = "sem_veiculo";
        motivo = "Programação sem veículo — aguardando logística";
      }

      previas.push({
        key: `${prog.id}|${data}`,
        programacao_id: prog.id,
        paciente_id: prog.paciente_id,
        paciente_nome: nome,
        cpf: pac?.cpf ?? null,
        telefone: pac?.telefone ?? null,
        data, dia_semana: dow,
        horario_sessao: prog.horario_sessao,
        horario_saida: prog.horario_saida,
        horario_retorno: prog.horario_retorno_previsto,
        municipio: prog.municipio_clinica,
        unidade_clinica: prog.unidade_clinica,
        unidade_saude_id: prog.unidade_saude_id,
        veiculo_id: prog.veiculo_id,
        veiculo_label: veiLabel,
        motorista_id: prog.motorista_id,
        motorista_nome: mot?.nome ?? null,
        motorista_telefone: mot?.telefone ?? null,
        acompanhante_json: prog.acompanhante,
        observacoes_programacao: prog.observacoes,
        situacao, motivo, agendamento_existente_id: agExistId,
      });
    }
  }

  previas.sort((a, b) =>
    a.data.localeCompare(b.data) ||
    a.horario_sessao.localeCompare(b.horario_sessao) ||
    a.paciente_nome.localeCompare(b.paciente_nome),
  );
  return previas;
}

export type ResultadoGeracao = {
  gerados: number;
  pulados: number;
  trechos_criados: number;
  erros: { key: string; erro: string }[];
};

export async function gerarTransportesHemodialise(
  previas: PreviaTransporteHemodialise[],
): Promise<ResultadoGeracao> {
  const ctx = await contextoUsuario();
  const usuario = ctx.nome ?? "Sistema";
  const res: ResultadoGeracao = { gerados: 0, pulados: 0, trechos_criados: 0, erros: [] };

  for (const p of previas) {
    if (p.situacao === "ja_existe" || p.situacao === "inativa" || p.situacao === "fora_vigencia") {
      res.pulados++;
      continue;
    }

    const conflito = p.situacao === "conflito_veiculo";
    const semVeiculo = p.situacao === "sem_veiculo" || conflito;
    const veiculo_id = conflito ? null : p.veiculo_id;
    const motorista_id = conflito ? null : p.motorista_id;

    const obs: string[] = [];
    if (p.observacoes_programacao) obs.push(p.observacoes_programacao);
    if (semVeiculo) obs.push("[Aguardando logística — veículo pendente]");
    if (conflito && p.motivo) obs.push(`[Conflito de veículo na geração: ${p.motivo}]`);

    const acompanhantes = Array.isArray(p.acompanhante_json) ? p.acompanhante_json : [];
    const primeiroAcomp = (acompanhantes[0] as { nome?: string } | undefined)?.nome ?? null;

    const insert = {
      tipo_transporte: "hemodialise",
      programacao_hemodialise_id: p.programacao_id,
      paciente_id: p.paciente_id,
      nome_paciente: p.paciente_nome,
      cpf: p.cpf ?? "",
      telefone: p.telefone ?? "",
      data_viagem: p.data,
      horario_procedimento: p.horario_sessao,
      horario_saida: p.horario_saida,
      horario_retorno_previsto: p.horario_retorno,
      municipio_destino: p.municipio,
      unidade_destino: p.unidade_clinica ?? "Clínica de Hemodiálise",
      unidade_solicitante: "Hemodiálise",
      procedimento: "Hemodiálise",
      veiculo_id,
      motorista_id,
      motorista_nome: conflito ? null : p.motorista_nome,
      motorista_telefone: conflito ? null : p.motorista_telefone,
      acompanhantes: acompanhantes as never,
      necessita_acompanhante: acompanhantes.length > 0,
      nome_acompanhante: primeiroAcomp,
      observacoes: obs.join(" ") || null,
      status: "Agendado" as const,
      criado_por: usuario,
      atualizado_por: usuario,
      criado_por_user_id: ctx.user_id,
    };

    const { data, error } = await supabase.from("agendamentos").insert(insert).select("id").single();
    if (error) {
      res.erros.push({ key: p.key, erro: error.message });
      continue;
    }
    res.gerados++;

    await supabase.from("historico_alteracoes").insert({
      agendamento_id: data.id,
      usuario_responsavel: usuario,
      acao: "Criação",
      dados_novos: { origem: "gerador_hemodialise", programacao_id: p.programacao_id } as never,
    });

    // --- Criar trechos de IDA e RETORNO automaticamente (H.5) ---
    // Interpretação de horários:
    //   IDA:     saída = horario_saida da programação; chegada = horario_sessao.
    //   RETORNO: saída = horario_sessao (sem campo próprio de saída da clínica);
    //            chegada = horario_retorno_previsto.
    // Duplicidade é evitada pelo upsert (agendamento_id + tipo_trecho).
    const obsTrecho = p.observacoes_programacao?.trim() || null;

    const idaSaida = p.horario_saida;
    const idaChegada = p.horario_sessao;
    const idaDefinido = !!veiculo_id && !!idaSaida && !!idaChegada;

    const retSaida = p.horario_sessao;
    const retChegada = p.horario_retorno;
    const retDefinido = !!veiculo_id && !!retSaida && !!retChegada;

    try {
      await upsertTrechoHemodialise({
        agendamento_id: data.id,
        programacao_hemodialise_id: p.programacao_id,
        tipo_trecho: "ida",
        veiculo_id,
        motorista_id,
        horario_saida: idaSaida,
        horario_chegada: idaChegada,
        observacao: obsTrecho,
        status: idaDefinido ? "definido" : "pendente",
      });
      res.trechos_criados++;
    } catch (e) {
      res.erros.push({ key: `${p.key}|ida`, erro: (e as Error).message });
    }

    try {
      await upsertTrechoHemodialise({
        agendamento_id: data.id,
        programacao_hemodialise_id: p.programacao_id,
        tipo_trecho: "retorno",
        veiculo_id,
        motorista_id,
        horario_saida: retSaida,
        horario_chegada: retChegada,
        observacao: obsTrecho,
        status: retDefinido ? "definido" : "pendente",
      });
      res.trechos_criados++;
    } catch (e) {
      res.erros.push({ key: `${p.key}|retorno`, erro: (e as Error).message });
    }
  }
  return res;
}

