import { supabase } from "@/integrations/supabase/client";
import { criarAgendamento, calcularIdade, type AgendamentoInsert } from "@/lib/agendamentos";
import { normalizarCPF, type Paciente } from "@/lib/pacientes";
import type { RestricaoVeiculo } from "@/lib/veiculos";

/** Busca um paciente já cadastrado pelo CPF (identificador oficial). */
export async function pacientePorCpf(cpf: string): Promise<Paciente | null> {
  const d = normalizarCPF(cpf);
  if (d.length !== 11) return null;
  const { data, error } = await supabase.from("pacientes").select("*").eq("cpf", d).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export type DadosAgendamentoGuiado = {
  data_viagem: string;
  horario_procedimento: string;
  municipio_destino: string;
  unidade_destino: string;
  procedimento: string;
  acompanhantes: number;
  restricao_veiculo: RestricaoVeiculo;
  necessita_maqueiro: boolean;
  observacoes_transporte: string;
  observacoes: string;
};

/**
 * Grava o agendamento usando exatamente a mesma estrutura do formulário completo.
 * Não existe tabela paralela: o destino é `public.agendamentos`.
 */
export async function criarAgendamentoGuiado(paciente: Paciente, d: DadosAgendamentoGuiado, statusInicial: string) {
  const acompanhantes = Array.from({ length: Math.max(0, d.acompanhantes) }, () => ({
    nome: "",
    cpf: "",
    telefone: "",
    vinculo: "",
    observacao: "",
  }));

  const payload = {
    nome_paciente: paciente.nome,
    cpf: paciente.cpf,
    cns: paciente.cns,
    telefone: paciente.telefone ?? "",
    cep: paciente.cep,
    logradouro: paciente.logradouro,
    numero: paciente.numero,
    complemento: paciente.complemento,
    bairro: paciente.bairro,
    cidade: paciente.cidade,
    estado: paciente.estado,
    data_nascimento: paciente.data_nascimento,
    idade: calcularIdade(paciente.data_nascimento),
    comorbidades: paciente.comorbidades,
    data_viagem: d.data_viagem,
    horario_procedimento: d.horario_procedimento,
    municipio_destino: d.municipio_destino,
    unidade_destino: d.unidade_destino,
    procedimento: d.procedimento,
    unidade_solicitante: "Não informada",
    necessita_acompanhante: d.acompanhantes > 0,
    acompanhantes: acompanhantes as never,
    observacoes: d.observacoes.trim() || null,
    restricao_veiculo: d.restricao_veiculo,
    necessita_maqueiro: d.necessita_maqueiro,
    observacoes_comorbidades_transporte: d.observacoes_transporte.trim() || null,
    status: statusInicial,
    paciente_id: paciente.id,
  } as AgendamentoInsert & { paciente_id: string; observacoes_comorbidades_transporte?: string | null };

  return criarAgendamento(payload);
}
