import { supabase } from "@/integrations/supabase/client";
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import { detectarConflitoHorario, lugaresDeAgendamento, type Veiculo } from "@/lib/veiculos";
import { getModoMotorista, rotuloMotorista, type ModoMotorista } from "@/lib/utilizacoesExtras";

/** Chave da viagem: data + veiculo + motorista (id ou nome legado) + horário de saída + horário de retorno.
 *  O mesmo veículo pode ter MAIS DE UMA viagem no mesmo dia, desde que os horários (saída/retorno)
 *  não se sobreponham. */
export type ViagemKey = {
  data_viagem: string;
  veiculo_id: string;
  motorista_ref: string; // motorista_id ou "nome:<texto>" para registros antigos sem id
  motorista_nome: string;
  horario_saida: string;
  horario_retorno_previsto: string;
};

export type Viagem = ViagemKey & {
  id: string;
  modo_motorista: ModoMotorista;
  motorista_id: string | null;
  motorista_label: string;
  motorista_matricula?: string | null;
  veiculo?: Veiculo | null;
  veiculo_nome: string;
  veiculo_placa: string;
  motorista_telefone: string;
  unidade_destino_principal: string;
  municipio_destino_principal: string;
  /** Todos os municípios reais atendidos pela viagem (multimunicípio). */
  municipios_destino: string[];
  pacientes: Agendamento[];
  total_pacientes: number;
  total_acompanhantes_solicitados: number;
};

const SEP = "|";

/** Referência do motorista na chave da viagem.
 *  `plantao` é uma situação operacional própria — não é "sem motorista" e não usa motorista_id. */
function motoristaRef(a: Pick<Agendamento, "motorista_id" | "motorista_nome"> & { modo_motorista?: string | null }): string {
  if (getModoMotorista(a) === "plantao" && !a.motorista_id) return "plantao";
  if (a.motorista_id) return `id:${a.motorista_id}`;
  const nome = (a.motorista_nome ?? "").trim();
  return nome ? `nome:${nome}` : "";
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

function hhmm(t: string | null | undefined): string {
  const minutos = minutosDoHorario(t);
  if (minutos === null) return "";
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function textoNormalizado(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function unidadeProximaScore(pretendida: string | null | undefined, existente: string | null | undefined): number {
  const p = textoNormalizado(pretendida);
  const e = textoNormalizado(existente);
  if (!p || !e) return 0;
  if (p === e) return 40;
  const tokensP = new Set(p.split(/\W+/).filter((t) => t.length >= 4));
  const tokensE = new Set(e.split(/\W+/).filter((t) => t.length >= 4));
  let iguais = 0;
  for (const token of tokensP) if (tokensE.has(token)) iguais++;
  return iguais > 0 ? 10 + iguais : 0;
}

export function viagemKey(
  a: Pick<Agendamento, "data_viagem" | "veiculo_id" | "motorista_id" | "motorista_nome" | "horario_saida" | "horario_retorno_previsto"> & {
    modo_motorista?: string | null;
  },
): string | null {
  if (!a.veiculo_id || !a.horario_saida) return null;
  return [
    a.data_viagem,
    a.veiculo_id,
    motoristaRef(a),
    hhmm(a.horario_saida),
    hhmm(a.horario_retorno_previsto),
  ].join(SEP);
}

export function parseViagemId(id: string): {
  data_viagem: string;
  veiculo_id: string;
  motorista_ref: string;
  horario_saida: string;
  horario_retorno_previsto: string;
} | null {
  const [data, veiculo_id, motorista_ref, horario_saida, horario_retorno_previsto] = id.split(SEP);
  if (!data || !veiculo_id || !horario_saida) return null;
  return {
    data_viagem: data,
    veiculo_id,
    motorista_ref: motorista_ref ?? "",
    horario_saida,
    horario_retorno_previsto: horario_retorno_previsto ?? "",
  };
}

/** Agrupa agendamentos em viagens distintas pela chave composta (saída + retorno). */
export async function agruparViagens(rows: Agendamento[], veiculos: Veiculo[]): Promise<Viagem[]> {
  const vmap = new Map(veiculos.map((v) => [v.id, v]));
  const mapa = new Map<string, Agendamento[]>();
  for (const r of rows) {
    if (r.status === "Cancelado") continue;
    const k = viagemKey(r);
    if (!k) continue;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k)!.push(r);
  }

  // 1. Coletar IDs de motoristas para buscar matrículas
  const motoristaIds = Array.from(new Set(rows.map(a => a.motorista_id).filter(Boolean))) as string[];
  let motoristasMap = new Map<string, any>();
  if (motoristaIds.length > 0) {
    const { data: mData } = await supabase.from("motoristas").select("id, matricula").in("id", motoristaIds);
    if (mData) motoristasMap = new Map(mData.map(m => [m.id, m]));
  }

  const viagens: Viagem[] = [];
  for (const [id, lista] of mapa) {
    const pacienteIds = Array.from(new Set(lista.map(a => a.paciente_id).filter(Boolean))) as string[];
    let pacientesMap = new Map<string, any>();
    
    if (pacienteIds.length > 0) {
      const { data: pData } = await supabase
        .from("pacientes")
        .select("*")
        .in("id", pacienteIds);
      if (pData) {
        pacientesMap = new Map(pData.map(p => [p.id, p]));
      }
    }

    const listaAtualizada = lista.map(a => {
      if (!a.paciente_id) return a;
      const p = pacientesMap.get(a.paciente_id);
      if (!p) return a;
      return {
        ...a,
        nome_paciente: p.nome,
        cpf: p.cpf,
        telefone: p.telefone || "",
        telefone_viagem:
          (a as Agendamento & { telefone_viagem?: string | null }).telefone_viagem ?? null,
        logradouro: p.logradouro,
        numero: p.numero,
        complemento: p.complemento,
        bairro: p.bairro,
        cidade: p.cidade,
        cns: p.cns,
        data_nascimento: p.data_nascimento,
        comorbidades: p.comorbidades
      };
    });

    listaAtualizada.sort((a, b) => a.horario_procedimento.localeCompare(b.horario_procedimento));
    const key = parseViagemId(id)!;
    const v = vmap.get(key.veiculo_id) ?? null;
    const first = listaAtualizada[0];
    const contUnidade = new Map<string, number>();
    const contMun = new Map<string, number>();
    for (const a of listaAtualizada) {
      contUnidade.set(a.unidade_destino, (contUnidade.get(a.unidade_destino) ?? 0) + 1);
      contMun.set(a.municipio_destino, (contMun.get(a.municipio_destino) ?? 0) + 1);
    }
    const topUnidade = [...contUnidade.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? first.unidade_destino;
    const topMun = [...contMun.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? first.municipio_destino;
    viagens.push({
      ...key,
      id,
      modo_motorista: getModoMotorista(first),
      motorista_id: first.motorista_id ?? null,
      motorista_label: rotuloMotorista(first),
      motorista_nome: first.motorista_nome ?? "",
      motorista_matricula: first.motorista_id ? motoristasMap.get(first.motorista_id)?.matricula : null,
      veiculo: v,
      veiculo_nome: v?.nome ?? first.veiculo ?? "Veículo",
      veiculo_placa: v?.placa ?? first.veiculo_placa ?? "—",
      motorista_telefone: first.motorista_telefone ?? v?.motorista_telefone ?? "",
      unidade_destino_principal: topUnidade,
      municipio_destino_principal: topMun,
      municipios_destino: [...contMun.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).map(([m]) => m),
      pacientes: listaAtualizada,
      total_pacientes: listaAtualizada.length,
      total_acompanhantes_solicitados: listaAtualizada.reduce((s, r) => s + getAcompanhantes(r).length, 0),
    });
  }
  viagens.sort((a, b) =>
    a.data_viagem.localeCompare(b.data_viagem) ||
    a.horario_saida.localeCompare(b.horario_saida) ||
    a.veiculo_nome.localeCompare(b.veiculo_nome),
  );
  return viagens;
}

/** Resumo de uma viagem existente (mesmo veículo + data + período exato saída/retorno),
 *  usado pelo dialog de logística para reaproveitar dados quando o usuário escolhe
 *  veículo/horários que coincidem com uma viagem já cadastrada. */
export type ViagemExistente = {
  /** Modo operacional de condução da viagem existente (motorista_definido | plantao | motorista_externo). */
  modo_motorista: ModoMotorista;
  motorista_id: string | null;
  motorista_nome: string | null;
  motorista_telefone: string | null;
  horario_saida: string | null;
  horario_retorno_previsto: string | null;
  local_saida: string | null;
  municipio_destino: string | null;
  unidade_destino: string | null;
  observacao_viagem: string | null;
  total_pacientes: number;
  ocupados: number;
  capacidade: number | null;
  restantes: number | null;
  lotado: boolean;
  conflito: boolean;
};

function maisFrequente<T>(values: (T | null | undefined)[]): T | null {
  const map = new Map<string, { v: T; n: number }>();
  for (const v of values) {
    if (v === null || v === undefined || v === "") continue;
    const k = String(v);
    const cur = map.get(k);
    if (cur) cur.n++;
    else map.set(k, { v, n: 1 });
  }
  let best: { v: T; n: number } | null = null;
  for (const e of map.values()) if (!best || e.n > best.n) best = e;
  return best?.v ?? null;
}

function resumirViagemExistente(
  lista: Agendamento[],
  horarioSaida: string,
  horarioRetorno: string,
  veiculo?: Pick<Veiculo, "capacidade"> | null,
): ViagemExistente {
  const motoristasIds = new Set(lista.map((a) => a.motorista_id ?? "").filter(Boolean));
  const municipios = new Set(lista.map((a) => textoNormalizado(a.municipio_destino)).filter(Boolean));
  const ocupados = lista.reduce((sum, a) => sum + lugaresDeAgendamento(a), 0);
  const capacidade = veiculo?.capacidade ?? null;
  const restantes = capacidade === null ? null : Math.max(0, capacidade - ocupados);
  return {
    modo_motorista: lista.length > 0 ? getModoMotorista(lista[0]) : "motorista_definido",
    motorista_id: maisFrequente(lista.map((a) => a.motorista_id)),
    motorista_nome: maisFrequente(lista.map((a) => a.motorista_nome)),
    motorista_telefone: maisFrequente(lista.map((a) => a.motorista_telefone)),
    horario_saida: horarioSaida,
    horario_retorno_previsto: horarioRetorno,
    local_saida: maisFrequente(lista.map((a) => a.local_saida)),
    municipio_destino: maisFrequente(lista.map((a) => a.municipio_destino)),
    unidade_destino: maisFrequente(lista.map((a) => a.unidade_destino)),
    observacao_viagem: maisFrequente(lista.map((a) => a.observacao_viagem)),
    total_pacientes: lista.length,
    ocupados,
    capacidade,
    restantes,
    lotado: capacidade !== null ? ocupados >= capacidade : false,
    conflito: motoristasIds.size > 1 || municipios.size > 1,
  };
}

/** Lista TODAS as viagens (períodos distintos) de um veículo numa data, sem o agendamento `ignorarId`. */
export function viagensDoVeiculoNaData(
  rows: Agendamento[],
  veiculoId: string,
  data: string,
  ignorarId?: string | null,
): { horario_saida: string; horario_retorno_previsto: string; pacientes: Agendamento[] }[] {
  const lista = rows.filter(
    (r) =>
      r.veiculo_id === veiculoId &&
      r.data_viagem === data &&
      r.status !== "Cancelado" &&
      r.id !== ignorarId &&
      r.horario_saida &&
      r.horario_retorno_previsto,
  );
  const buckets = new Map<string, Agendamento[]>();
  for (const a of lista) {
    const k = `${hhmm(a.horario_saida)}|${hhmm(a.horario_retorno_previsto)}`;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(a);
  }
  return [...buckets.entries()].map(([k, pacientes]) => {
    const [s, r] = k.split("|");
    return { horario_saida: s, horario_retorno_previsto: r, pacientes };
  });
}

/** Retorna a viagem existente do veículo no MESMO PERÍODO (saída + retorno) exatos,
 *  para reaproveitar dados no dialog de logística. */
export function viagemDoVeiculoNoPeriodo(
  rows: Agendamento[],
  veiculoId: string,
  data: string,
  saida: string,
  retorno: string,
  ignorarId?: string | null,
): ViagemExistente | null {
  const s = hhmm(saida);
  const r = hhmm(retorno);
  if (!s || !r) return null;
  const lista = rows.filter(
    (a) =>
      a.veiculo_id === veiculoId &&
      a.data_viagem === data &&
      a.status !== "Cancelado" &&
      a.id !== ignorarId &&
      hhmm(a.horario_saida) === s &&
      hhmm(a.horario_retorno_previsto) === r,
  );
  if (lista.length === 0) return null;
  return resumirViagemExistente(lista, s, r);
}

export type LocalizarViagemPorHorarioPacienteArgs = {
  municipio_destino?: string | null;
  unidade_destino?: string | null;
  veiculo?: Pick<Veiculo, "capacidade"> | null;
  ignorarId?: string | null;
  lugaresNecessarios?: number;
};

/** Localiza viagem existente quando o horário do PROCEDIMENTO do paciente cai dentro
 *  do intervalo operacional da viagem (saída <= procedimento <= retorno).
 *  Não exige que o usuário informe saída/retorno antes: esses campos vêm da viagem encontrada. */
export function localizarViagemPorHorarioPaciente(
  rows: Agendamento[],
  veiculoId: string,
  data: string,
  horarioProcedimento: string | null | undefined,
  args: LocalizarViagemPorHorarioPacienteArgs = {},
): ViagemExistente | null {
  const hp = minutosDoHorario(horarioProcedimento);
  if (!veiculoId || !data || hp === null) return null;

  const municipioPretendido = textoNormalizado(args.municipio_destino);
  const unidadePretendida = args.unidade_destino ?? null;
  const buckets = new Map<string, Agendamento[]>();

  for (const a of rows) {
    if (a.veiculo_id !== veiculoId) continue;
    if (a.data_viagem !== data) continue;
    if (a.status === "Cancelado") continue;
    if (args.ignorarId && a.id === args.ignorarId) continue;
    const saida = minutosDoHorario(a.horario_saida);
    const retorno = minutosDoHorario(a.horario_retorno_previsto);
    if (saida === null || retorno === null || saida > retorno) continue;
    if (!(saida <= hp && hp <= retorno)) continue;

    const municipioViagem = textoNormalizado(a.municipio_destino);
    if (municipioPretendido && municipioViagem && municipioPretendido !== municipioViagem) continue;

    const key = `${hhmm(a.horario_saida)}|${hhmm(a.horario_retorno_previsto)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(a);
  }

  let melhor: { viagem: ViagemExistente; score: number; duracao: number } | null = null;
  for (const [key, lista] of buckets) {
    const [s, r] = key.split("|");
    const viagem = resumirViagemExistente(lista, s, r, args.veiculo);
    let score = 0;
    if (municipioPretendido && textoNormalizado(viagem.municipio_destino) === municipioPretendido) score += 100;
    score += unidadeProximaScore(unidadePretendida, viagem.unidade_destino);
    if (viagem.restantes !== null) {
      const necessarios = args.lugaresNecessarios ?? 1;
      score += viagem.restantes >= necessarios ? 25 : -25;
      score += Math.min(viagem.restantes, 10);
    }
    score += Math.min(viagem.total_pacientes, 10);
    const duracao = (minutosDoHorario(r) ?? hp) - (minutosDoHorario(s) ?? hp);
    if (!melhor || score > melhor.score || (score === melhor.score && duracao < melhor.duracao)) {
      melhor = { viagem, score, duracao };
    }
  }

  return melhor?.viagem ?? null;
}

/** Calcula ocupação (paciente + acompanhantes) de uma viagem específica (período exato). */
export function ocupacaoDaViagem(
  veiculo: { capacidade: number } | null | undefined,
  rows: Agendamento[],
  data: string,
  veiculoId: string,
  saida: string,
  retorno: string,
  ignorarId?: string | null,
): { ocupados: number; capacidade: number; restantes: number; lotado: boolean } | null {
  if (!veiculo) return null;
  const s = hhmm(saida);
  const r = hhmm(retorno);
  const lista = rows.filter(
    (a) =>
      a.veiculo_id === veiculoId &&
      a.data_viagem === data &&
      a.status !== "Cancelado" &&
      a.id !== ignorarId &&
      hhmm(a.horario_saida) === s &&
      hhmm(a.horario_retorno_previsto) === r,
  );
  const ocupados = lista.reduce((sum, a) => sum + 1 + getAcompanhantes(a).length, 0);
  const restantes = Math.max(0, veiculo.capacidade - ocupados);
  return { ocupados, capacidade: veiculo.capacidade, restantes, lotado: ocupados >= veiculo.capacidade };
}

/** Re-exporta o detector de sobreposição para conveniência. */
export { detectarConflitoHorario };
