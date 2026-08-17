import { supabase } from "@/integrations/supabase/client";
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import {
  getRestricaoVeiculo,
  intersecaoRestricoesObrigatorias,
  prioridadeNaoAtendida,
  restricaoEhPrioridade,
  veiculoCompativelComRestricao,
  type RestricaoVeiculo,
  type Veiculo,
} from "@/lib/veiculos";
import {
  detectarConflitoUtilizacaoExtra,
  hhmm,
  minutosDoHorario,
  type UtilizacaoExtra,
} from "@/lib/utilizacoesExtras";

// ============================================================
// TROCA OPERACIONAL DE RECURSOS DA VIAGEM (veículo / motorista)
// Avalia disponibilidade real do período: outras viagens, utilizações
// extras, manutenção/intercorrência aberta, capacidade e restrições
// obrigatórias dos pacientes já alocados.
// Nada aqui altera pacientes ou dados assistenciais.
// ============================================================

export type Indisponibilidade = {
  veiculo_id: string;
  tipo: string;
  motivo: string;
  data_parada: string;
};

/** Intercorrências (manutenção/pane) ABERTAS ou que cobrem a data informada. */
export async function listarIndisponibilidadesNaData(data: string): Promise<Indisponibilidade[]> {
  const { data: rows, error } = await supabase
    .from("veiculo_intercorrencias")
    .select("veiculo_id, tipo, motivo, data_parada, data_retorno")
    .lte("data_parada", data);
  if (error) throw error;
  return (rows ?? [])
    .filter((i) => !i.data_retorno || i.data_retorno >= data)
    .map((i) => ({ veiculo_id: i.veiculo_id, tipo: i.tipo, motivo: i.motivo, data_parada: i.data_parada }));
}

export type AvaliacaoVeiculo = {
  veiculo: Veiculo;
  disponivel: boolean;
  /** Motivo objetivo do bloqueio (exibido na lista de indisponíveis). */
  motivo: string | null;
  /** Aviso não bloqueante (ex.: prioridade de carro de passeio não atendida). */
  aviso: string | null;
  atual: boolean;
};

export type ContextoTroca = {
  data: string;
  saida: string;
  retorno: string | null;
  /** IDs dos agendamentos da viagem em edição (ignorados nos conflitos). */
  idsDaViagem: string[];
  passageiros: number;
  restricoes: RestricaoVeiculo[];
  veiculoAtualId: string;
};

/** Passageiros atualmente alocados na viagem (paciente + acompanhantes). */
export function passageirosDaViagem(pacientes: Agendamento[]): number {
  return pacientes.reduce((s, p) => s + 1 + getAcompanhantes(p).length, 0);
}

export function restricoesDaViagem(pacientes: Agendamento[]): RestricaoVeiculo[] {
  return pacientes.map((p) => getRestricaoVeiculo(p));
}

/** Conflito com outra viagem do mesmo veículo, ignorando os agendamentos da própria viagem. */
function conflitoOutraViagem(
  veiculoId: string,
  ctx: ContextoTroca,
  agendamentos: Agendamento[],
): { saida: string; retorno: string } | null {
  const s = minutosDoHorario(ctx.saida);
  const r = minutosDoHorario(ctx.retorno);
  if (s === null || r === null) return null;
  const ids = new Set(ctx.idsDaViagem);
  for (const a of agendamentos) {
    if (ids.has(a.id)) continue;
    if (a.veiculo_id !== veiculoId) continue;
    if (a.data_viagem !== ctx.data) continue;
    if (a.status === "Cancelado") continue;
    const as = minutosDoHorario(a.horario_saida);
    const ar = minutosDoHorario(a.horario_retorno_previsto);
    if (as === null || ar === null) continue;
    if (as < r && s < ar) {
      return { saida: hhmm(a.horario_saida), retorno: hhmm(a.horario_retorno_previsto) };
    }
  }
  return null;
}

/** Avalia TODOS os veículos para a troca, separando disponíveis e indisponíveis com motivo. */
export function avaliarVeiculosParaTroca(
  veiculos: Veiculo[],
  ctx: ContextoTroca,
  agendamentos: Agendamento[],
  extras: UtilizacaoExtra[],
  indisponibilidades: Indisponibilidade[],
): AvaliacaoVeiculo[] {
  const obrig = intersecaoRestricoesObrigatorias(ctx.restricoes);
  const temPrioridadePasseio = ctx.restricoes.some(restricaoEhPrioridade);

  return veiculos
    .map<AvaliacaoVeiculo>((v) => {
      const atual = v.id === ctx.veiculoAtualId;
      let motivo: string | null = null;
      let aviso: string | null = null;

      if (!v.ativo) motivo = "Veículo inativo";

      if (!motivo) {
        const ind = indisponibilidades.find((i) => i.veiculo_id === v.id);
        if (ind) motivo = `Indisponível · ${ind.tipo} — ${ind.motivo}`;
      }

      if (!motivo && v.capacidade < ctx.passageiros) {
        motivo = `Capacidade insuficiente · comporta ${v.capacidade}, a viagem possui ${ctx.passageiros} passageiro(s)`;
      }

      if (!motivo && obrig.permitidos && !veiculoCompativelComRestricao(v.tipo, obrig.restricao)) {
        motivo = "Incompatível com a necessidade de transporte dos pacientes";
      }

      if (!motivo && !atual) {
        const c = conflitoOutraViagem(v.id, ctx, agendamentos);
        if (c) motivo = `Em outra viagem entre ${c.saida} e ${c.retorno}`;
      }

      if (!motivo && ctx.retorno) {
        const ce = detectarConflitoUtilizacaoExtra(v.id, ctx.data, ctx.saida, ctx.retorno, null, extras);
        if (ce) motivo = `Utilização extra · ${ce.tipo_utilizacao} (${ce.hora_saida}–${ce.hora_retorno ?? "—"})`;
      }

      if (!motivo && temPrioridadePasseio && prioridadeNaoAtendida(v.tipo, "carro_passeio")) {
        aviso = "Há prioridade de carro de passeio nesta viagem";
      }

      return { veiculo: v, disponivel: !motivo, motivo, aviso, atual };
    })
    .sort((a, b) =>
      Number(b.disponivel) - Number(a.disponivel) ||
      Number(b.atual) - Number(a.atual) ||
      a.veiculo.nome.localeCompare(b.veiculo.nome, "pt-BR"),
    );
}

/** Conflito do MOTORISTA nominal no período (outras viagens e utilizações extras). */
export function conflitoMotoristaNoPeriodo(
  motoristaId: string,
  ctx: ContextoTroca,
  agendamentos: Agendamento[],
  extras: UtilizacaoExtra[],
): { saida: string; retorno: string } | null {
  const s = minutosDoHorario(ctx.saida);
  const r = minutosDoHorario(ctx.retorno);
  if (s === null || r === null) return null;
  const ids = new Set(ctx.idsDaViagem);
  for (const a of agendamentos) {
    if (ids.has(a.id)) continue;
    if (a.motorista_id !== motoristaId) continue;
    if (a.data_viagem !== ctx.data) continue;
    if (a.status === "Cancelado") continue;
    const as = minutosDoHorario(a.horario_saida);
    const ar = minutosDoHorario(a.horario_retorno_previsto);
    if (as === null || ar === null) continue;
    if (as < r && s < ar) return { saida: hhmm(a.horario_saida), retorno: hhmm(a.horario_retorno_previsto) };
  }
  for (const u of extras) {
    if (u.status === "cancelada") continue;
    if (u.motorista_id !== motoristaId) continue;
    if (u.data_utilizacao !== ctx.data) continue;
    const us = minutosDoHorario(u.hora_saida);
    const ur = minutosDoHorario(u.hora_retorno);
    if (us === null || ur === null) continue;
    if (us < r && s < ur) return { saida: hhmm(u.hora_saida), retorno: hhmm(u.hora_retorno) };
  }
  return null;
}
