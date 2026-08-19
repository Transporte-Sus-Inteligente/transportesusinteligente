import { supabase } from "@/integrations/supabase/client";
import { getUsuarioAtual, type AgendamentoUpdate } from "./agendamentos";
import { parseViagemId } from "./viagens";

/**
 * Atualiza os campos de diária para TODOS os agendamentos que compõem uma viagem.
 * A diária é um atributo da viagem, portanto todos os passageiros daquela janela
 * (veículo + data + horários) devem refletir a mesma informação.
 */
export async function atualizarDiariaViagem(
  viagemId: string,
  possuiDiaria: boolean,
  valorDiaria?: number | null
) {
  const usuario = await getUsuarioAtual();
  const key = parseViagemId(viagemId);
  if (!key) throw new Error("ID de viagem inválido.");

  const now = new Date().toISOString();
  
  // 1. Localizar todos os agendamentos da viagem
  const { data: agendamentos, error: errSearch } = await supabase
    .from("agendamentos")
    .select("id")
    .eq("data_viagem", key.data_viagem)
    .eq("veiculo_id", key.veiculo_id)
    .eq("horario_saida", key.horario_saida)
    .eq("horario_retorno_previsto", key.horario_retorno_previsto)
    .neq("status", "Cancelado");

  if (errSearch) throw errSearch;
  if (!agendamentos || agendamentos.length === 0) {
    throw new Error("Nenhum agendamento encontrado para esta viagem.");
  }

  const ids = agendamentos.map(a => a.id);
  
  const patch: AgendamentoUpdate = {
    possui_diaria: possuiDiaria,
    valor_diaria: possuiDiaria ? (valorDiaria || 0) : null,
    diaria_atualizado_por: usuario,
    diaria_atualizado_em: now,
    atualizado_por: usuario
  };

  // 2. Atualizar em lote
  const { error: errUpdate } = await supabase
    .from("agendamentos")
    .update(patch)
    .in("id", ids);

  if (errUpdate) throw errUpdate;

  // 3. Registrar no histórico (apenas um registro por viagem para não poluir, ou um por agendamento?)
  // Por segurança e padrão do sistema, registramos em cada agendamento
  const historicos = ids.map(id => ({
    agendamento_id: id,
    usuario_responsavel: usuario,
    acao: "Atualização de Diária",
    dados_novos: patch as any
  }));

  const { error: errHist } = await supabase
    .from("historico_alteracoes")
    .insert(historicos);

  if (errHist) {
    console.error("Erro ao gravar histórico de diária:", errHist);
  }

  return { success: true, count: ids.length };
}
