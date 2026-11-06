import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { agruparViagens, type Viagem } from "./viagens";
import { listarVeiculos } from "./veiculos";
import { listarAgendamentosPorTipo } from "./agendamentos";
import { subDays, startOfMonth, endOfMonth, startOfYear, endOfYear, startOfDay, endOfDay, subMonths, isWithinInterval, parseISO } from "date-fns";

export async function getHistoricoMotorista(motoristaId: string, filtros?: {
  inicio?: string;
  fim?: string;
  veiculoId?: string;
  municipio?: string;
}) {
  const allRows = await listarAgendamentosPorTipo("todos");
  const veiculos = await listarVeiculos();
  
  // Agrupa todas as viagens do sistema primeiro
  const todasViagens = await agruparViagens(allRows, veiculos);
  
  // Filtra as viagens deste motorista
  let viagens = todasViagens.filter(v => v.motorista_ref === `id:${motoristaId}`);
  
  // Aplica filtros adicionais
  if (filtros?.inicio) {
    viagens = viagens.filter(v => v.data_viagem >= filtros.inicio!);
  }
  if (filtros?.fim) {
    viagens = viagens.filter(v => v.data_viagem <= filtros.fim!);
  }
  if (filtros?.veiculoId) {
    viagens = viagens.filter(v => v.veiculo_id === filtros.veiculoId);
  }
  if (filtros?.municipio) {
    viagens = viagens.filter(v => 
      v.municipio_destino_principal.toLowerCase().includes(filtros.municipio!.toLowerCase()) ||
      v.pacientes.some(p => p.municipio_destino.toLowerCase().includes(filtros.municipio!.toLowerCase()))
    );
  }

  // Filtra por datas se fornecidas (intervalo inclusivo)
  let filtradas = viagens;
  if (filtros?.inicio || filtros?.fim) {
    filtradas = viagens.filter(v => {
      const dv = parseISO(v.data_viagem);
      const s = filtros.inicio ? startOfDay(parseISO(filtros.inicio)) : startOfDay(subMonths(new Date(), 12));
      const e = filtros.fim ? endOfDay(parseISO(filtros.fim)) : endOfDay(new Date());
      return isWithinInterval(dv, { start: s, end: e });
    });
  }

  // Indicadores baseados nas viagens FILTRADAS
  const hoje = new Date().toISOString().slice(0, 10);
  const realizadas = filtradas.filter(v => v.data_viagem < hoje);
  const programadas = filtradas.filter(v => v.data_viagem >= hoje);

  const veiculosIds = new Set(filtradas.map(v => v.veiculo_id));
  const municipios = new Set(filtradas.flatMap(v => [
    v.municipio_destino_principal,
    ...v.pacientes.map(p => p.municipio_destino)
  ].filter(Boolean)));

  return {
    viagensRealizadas: realizadas,
    viagensProgramadas: programadas,
    totalRealizadas: realizadas.length,
    ultimaViagem: realizadas.length > 0 ? realizadas[realizadas.length - 1].data_viagem : null,
    totalVeiculos: veiculosIds.size,
    totalMunicipios: municipios.size,
  };
}

export async function getHistoricoVeiculo(veiculoId: string, filtros?: {
  inicio?: string;
  fim?: string;
  motoristaId?: string;
  municipio?: string;
}) {
  const allRows = await listarAgendamentosPorTipo("todos");
  const veiculos = await listarVeiculos();
  
  const todasViagens = await agruparViagens(allRows, veiculos);
  
  let viagens = todasViagens.filter(v => v.veiculo_id === veiculoId);
  
  if (filtros?.inicio) viagens = viagens.filter(v => v.data_viagem >= filtros.inicio!);
  if (filtros?.fim) viagens = viagens.filter(v => v.data_viagem <= filtros.fim!);
  if (filtros?.motoristaId) viagens = viagens.filter(v => v.motorista_ref === `id:${filtros.motoristaId}`);
  if (filtros?.municipio) {
    viagens = viagens.filter(v => 
      v.municipio_destino_principal.toLowerCase().includes(filtros.municipio!.toLowerCase()) ||
      v.pacientes.some(p => p.municipio_destino.toLowerCase().includes(filtros.municipio!.toLowerCase()))
    );
  }

  let filtradas = viagens;
  if (filtros?.inicio || filtros?.fim) {
    filtradas = viagens.filter(v => {
      const dv = parseISO(v.data_viagem);
      const s = filtros.inicio ? startOfDay(parseISO(filtros.inicio)) : startOfDay(subMonths(new Date(), 12));
      const e = filtros.fim ? endOfDay(parseISO(filtros.fim)) : endOfDay(new Date());
      return isWithinInterval(dv, { start: s, end: e });
    });
  }

  const hoje = new Date().toISOString().slice(0, 10);
  const realizadas = filtradas.filter(v => v.data_viagem < hoje);
  const programadas = filtradas.filter(v => v.data_viagem >= hoje);

  // Resumo de motoristas baseado nas viagens FILTRADAS
  const motMap = new Map<string, { nome: string; viagens: number; ultima: string }>();
  for (const v of filtradas) {
    const key = v.motorista_ref;
    if (!key) continue;
    const cur = motMap.get(key) || { nome: v.motorista_nome, viagens: 0, ultima: v.data_viagem };
    cur.viagens++;
    if (v.data_viagem > cur.ultima) cur.ultima = v.data_viagem;
    motMap.set(key, cur);
  }

  return {
    viagensRealizadas: realizadas,
    viagensProgramadas: programadas,
    resumoMotoristas: Array.from(motMap.values()).sort((a, b) => b.viagens - a.viagens),
    totalViagens: filtradas.length,
    totalMotoristas: motMap.size,
    ultimoMotorista: filtradas.length > 0 ? filtradas[filtradas.length - 1].motorista_nome : null,
    ultimaUtilizacao: filtradas.length > 0 ? filtradas[filtradas.length - 1].data_viagem : null,
  };
}

export type VeiculoIntercorrencia = Database["public"]["Tables"]["veiculo_intercorrencias"]["Row"];

export async function listarIntercorrencias(veiculoId: string) {
  const { data, error } = await supabase
    .from("veiculo_intercorrencias")
    .select("*")
    .eq("veiculo_id", veiculoId)
    .order("data_parada", { ascending: false });
  if (error) throw error;
  return data;
}

export async function registrarIntercorrencia(input: Database["public"]["Tables"]["veiculo_intercorrencias"]["Insert"]) {
  const { data: intercorrencias } = await supabase
    .from("veiculo_intercorrencias")
    .select("id")
    .eq("veiculo_id", input.veiculo_id)
    .is("data_retorno", null);
  
  if (intercorrencias && intercorrencias.length > 0) {
    throw new Error("Este veículo já possui uma intercorrência aberta.");
  }

  const { data: userData } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("veiculo_intercorrencias")
    .insert({ ...input, criado_por_user_id: userData.user?.id })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function registrarRetorno(id: string, patch: Pick<VeiculoIntercorrencia, "data_retorno" | "hora_retorno"> & Partial<Pick<VeiculoIntercorrencia, "observacao_retorno">>) {
  if (!id || !patch.data_retorno || !patch.hora_retorno) {
    throw new Error("Informe a data e a hora do retorno.");
  }
    const { data: inter, error: readError } = await supabase
      .from("veiculo_intercorrencias")
      .select("data_parada")
      .eq("id", id)
      .is("data_retorno", null)
      .single();
    if (readError) throw readError;
    if (inter && patch.data_retorno < inter.data_parada) {
      throw new Error("A data de retorno não pode ser anterior à data de parada.");
    }
  // O banco atual possui apenas estes campos de retorno; updated_at é atualizado pelo trigger existente.
  const updatePayload = {
    data_retorno: patch.data_retorno,
    hora_retorno: patch.hora_retorno,
    observacao_retorno: patch.observacao_retorno ?? null,
  };

  const { data, error } = await supabase
    .from("veiculo_intercorrencias")
    .update(updatePayload)
    .eq("id", id)
    .is("data_retorno", null)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export function getDisponibilidadeVeiculo(intercorrencias: VeiculoIntercorrencia[]) {
  const aberta = intercorrencias.find(i => !i.data_retorno);
  if (aberta) {
    return {
      disponivel: false,
      status: "INDISPONÍVEL",
      desde: aberta.data_parada,
      motivo: aberta.tipo,
      detalhes: aberta.motivo,
      intercorrenciaId: aberta.id
    };
  }
  const ultima = intercorrencias.filter(i => !!i.data_retorno).sort((a, b) => (b.data_retorno ?? "").localeCompare(a.data_retorno ?? ""))[0];
  return {
    disponivel: true,
    status: "DISPONÍVEL",
    desde: ultima ? ultima.data_retorno : null,
  };
}
