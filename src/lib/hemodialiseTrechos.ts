/**
 * Camada de dados isolada para os trechos IDA/RETORNO dos transportes de hemodiálise.
 *
 * NÃO altera hemodialise.ts, agendamentos.ts, viagens.ts, nem qualquer tela.
 * Consome a tabela `transportes_hemodialise_trechos` criada em H.1.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type TipoTrechoHemodialise = "ida" | "retorno";
export type StatusTrechoHemodialise = "pendente" | "definido" | "cancelado";

export type TrechoHemodialise =
  Database["public"]["Tables"]["transportes_hemodialise_trechos"]["Row"];
export type TrechoHemodialiseInsert =
  Database["public"]["Tables"]["transportes_hemodialise_trechos"]["Insert"];
export type TrechoHemodialiseUpdate =
  Database["public"]["Tables"]["transportes_hemodialise_trechos"]["Update"];

export type TrechosPorAgendamento = {
  ida: TrechoHemodialise | null;
  retorno: TrechoHemodialise | null;
};

/** Origem do dado exibido — persistido (trecho real) ou fallback (herda do agendamento). */
export type OrigemTrecho = "trecho" | "fallback";

export type TrechoView = {
  origem: OrigemTrecho;
  tipo_trecho: TipoTrechoHemodialise;
  trecho_id: string | null;
  agendamento_id: string;
  programacao_hemodialise_id: string | null;
  veiculo_id: string | null;
  motorista_id: string | null;
  horario_saida: string | null;
  horario_chegada: string | null;
  observacao: string | null;
  status: StatusTrechoHemodialise;
};

export type UpsertTrechoInput = {
  agendamento_id: string;
  programacao_hemodialise_id?: string | null;
  tipo_trecho: TipoTrechoHemodialise;
  veiculo_id?: string | null;
  motorista_id?: string | null;
  horario_saida?: string | null;
  horario_chegada?: string | null;
  observacao?: string | null;
  status?: StatusTrechoHemodialise;
};

// -----------------------------------------------------------------------------
// Contexto do usuário (mesmo padrão de hemodialise.ts, mantido local para
// não criar dependência cíclica).
// -----------------------------------------------------------------------------
async function contextoUsuario(): Promise<{
  user_id: string | null;
  nome: string | null;
}> {
  const { data: u } = await supabase.auth.getUser();
  const user_id = u.user?.id ?? null;
  if (!user_id) return { user_id: null, nome: null };
  const { data: p } = await supabase
    .from("profiles")
    .select("nome, email")
    .eq("user_id", user_id)
    .maybeSingle();
  return {
    user_id,
    nome: (p?.nome as string | null) ?? (p?.email as string | null) ?? null,
  };
}

// -----------------------------------------------------------------------------
// Consultas
// -----------------------------------------------------------------------------

/**
 * Lista todos os trechos dos agendamentos informados, já agrupados por
 * agendamento_id em { ida, retorno }.
 */
export async function listarTrechosPorAgendamento(
  agendamentoIds: string[],
): Promise<Record<string, TrechosPorAgendamento>> {
  const resultado: Record<string, TrechosPorAgendamento> = {};
  if (!agendamentoIds.length) return resultado;

  const ids = [...new Set(agendamentoIds.filter(Boolean))];
  const { data, error } = await supabase
    .from("transportes_hemodialise_trechos")
    .select("*")
    .in("agendamento_id", ids);
  if (error) throw error;

  for (const id of ids) resultado[id] = { ida: null, retorno: null };
  for (const t of data ?? []) {
    const bucket = resultado[t.agendamento_id] ?? { ida: null, retorno: null };
    if (t.tipo_trecho === "ida") bucket.ida = t;
    else if (t.tipo_trecho === "retorno") bucket.retorno = t;
    resultado[t.agendamento_id] = bucket;
  }
  return resultado;
}

/** Busca os trechos (ida/retorno) de um único agendamento. */
export async function buscarTrechosDoAgendamento(
  agendamentoId: string,
): Promise<TrechosPorAgendamento> {
  const map = await listarTrechosPorAgendamento([agendamentoId]);
  return map[agendamentoId] ?? { ida: null, retorno: null };
}

// -----------------------------------------------------------------------------
// Escrita
// -----------------------------------------------------------------------------

/**
 * Upsert por (agendamento_id, tipo_trecho). Garante no máximo 1 ida e 1 retorno
 * por agendamento — a unicidade também é reforçada por índice único no banco.
 */
export async function upsertTrechoHemodialise(
  input: UpsertTrechoInput,
): Promise<TrechoHemodialise> {
  if (!input.agendamento_id) throw new Error("agendamento_id é obrigatório.");
  if (input.tipo_trecho !== "ida" && input.tipo_trecho !== "retorno") {
    throw new Error("tipo_trecho inválido.");
  }

  const ctx = await contextoUsuario();

  // Procura trecho existente para decidir insert vs update.
  const { data: existente, error: errBusca } = await supabase
    .from("transportes_hemodialise_trechos")
    .select("id")
    .eq("agendamento_id", input.agendamento_id)
    .eq("tipo_trecho", input.tipo_trecho)
    .maybeSingle();
  if (errBusca) throw errBusca;

  const payloadComum = {
    veiculo_id: input.veiculo_id ?? null,
    motorista_id: input.motorista_id ?? null,
    horario_saida: input.horario_saida ?? null,
    horario_chegada: input.horario_chegada ?? null,
    observacao: input.observacao?.trim() || null,
    status: input.status ?? "definido",
  };

  if (existente?.id) {
    const patch: TrechoHemodialiseUpdate = { ...payloadComum };
    const { data, error } = await supabase
      .from("transportes_hemodialise_trechos")
      .update(patch)
      .eq("id", existente.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const insert: TrechoHemodialiseInsert = {
    agendamento_id: input.agendamento_id,
    programacao_hemodialise_id: input.programacao_hemodialise_id ?? null,
    tipo_trecho: input.tipo_trecho,
    ...payloadComum,
    criado_por: ctx.nome,
    criado_por_user_id: ctx.user_id,
  };
  const { data, error } = await supabase
    .from("transportes_hemodialise_trechos")
    .insert(insert)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Marca um trecho como cancelado. Nunca deleta fisicamente. */
export async function cancelarTrechoHemodialise(
  trechoId: string,
): Promise<TrechoHemodialise> {
  const { data, error } = await supabase
    .from("transportes_hemodialise_trechos")
    .update({ status: "cancelado" })
    .eq("id", trechoId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// -----------------------------------------------------------------------------
// Conflito de veículo por trecho
// -----------------------------------------------------------------------------

export type ConflitoTrechoHemodialise = {
  conflito_trecho_id: string;
  conflito_agendamento_id: string;
  conflito_tipo_trecho: string;
  conflito_saida: string;
  conflito_chegada: string;
};

export async function verificarConflitoTrechoHemodialise(params: {
  veiculo_id: string;
  data: string; // YYYY-MM-DD
  horario_saida: string; // HH:MM(:SS)
  horario_chegada: string;
  ignorar_trecho_id?: string | null;
}): Promise<ConflitoTrechoHemodialise[]> {
  const { data, error } = await supabase.rpc("check_conflito_trecho_hemodialise", {
    _veiculo_id: params.veiculo_id,
    _data: params.data,
    _saida: params.horario_saida,
    _chegada: params.horario_chegada,
    _ignorar_trecho_id: params.ignorar_trecho_id ?? undefined,
  });
  if (error) throw error;
  return (data ?? []) as ConflitoTrechoHemodialise[];
}

// -----------------------------------------------------------------------------
// Leitura tolerante — compatibilidade com transportes gerados antes de H.1
// -----------------------------------------------------------------------------

/**
 * Campos mínimos do agendamento usados para montar o fallback quando o trecho
 * ainda não existe (transportes criados antes da tabela de trechos).
 */
export type AgendamentoParaFallback = {
  id: string;
  programacao_hemodialise_id?: string | null;
  veiculo_id: string | null;
  motorista_id: string | null;
  horario_saida: string | null;
  horario_retorno_previsto: string | null;
  observacoes?: string | null;
};

/**
 * Retorna { ida, retorno } no formato de exibição, usando o trecho persistido
 * quando existe e caindo para os dados do próprio agendamento (`origem = 'fallback'`)
 * quando não existe. Nunca cria registro — apenas monta a view.
 */
export function montarTrechosComFallback(
  agendamento: AgendamentoParaFallback,
  trechos: TrechosPorAgendamento,
): { ida: TrechoView; retorno: TrechoView } {
  const base = {
    agendamento_id: agendamento.id,
    programacao_hemodialise_id: agendamento.programacao_hemodialise_id ?? null,
  };

  const ida: TrechoView = trechos.ida
    ? {
        origem: "trecho",
        tipo_trecho: "ida",
        trecho_id: trechos.ida.id,
        agendamento_id: trechos.ida.agendamento_id,
        programacao_hemodialise_id: trechos.ida.programacao_hemodialise_id,
        veiculo_id: trechos.ida.veiculo_id,
        motorista_id: trechos.ida.motorista_id,
        horario_saida: trechos.ida.horario_saida,
        horario_chegada: trechos.ida.horario_chegada,
        observacao: trechos.ida.observacao,
        status: trechos.ida.status as StatusTrechoHemodialise,
      }
    : {
        origem: "fallback",
        tipo_trecho: "ida",
        trecho_id: null,
        ...base,
        veiculo_id: agendamento.veiculo_id,
        motorista_id: agendamento.motorista_id,
        horario_saida: agendamento.horario_saida,
        horario_chegada: null,
        observacao: agendamento.observacoes ?? null,
        status: "pendente",
      };

  const retorno: TrechoView = trechos.retorno
    ? {
        origem: "trecho",
        tipo_trecho: "retorno",
        trecho_id: trechos.retorno.id,
        agendamento_id: trechos.retorno.agendamento_id,
        programacao_hemodialise_id: trechos.retorno.programacao_hemodialise_id,
        veiculo_id: trechos.retorno.veiculo_id,
        motorista_id: trechos.retorno.motorista_id,
        horario_saida: trechos.retorno.horario_saida,
        horario_chegada: trechos.retorno.horario_chegada,
        observacao: trechos.retorno.observacao,
        status: trechos.retorno.status as StatusTrechoHemodialise,
      }
    : {
        origem: "fallback",
        tipo_trecho: "retorno",
        trecho_id: null,
        ...base,
        veiculo_id: agendamento.veiculo_id,
        motorista_id: agendamento.motorista_id,
        horario_saida: null,
        horario_chegada: agendamento.horario_retorno_previsto,
        observacao: agendamento.observacoes ?? null,
        status: "pendente",
      };

  return { ida, retorno };
}
