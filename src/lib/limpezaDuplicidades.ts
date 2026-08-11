import { supabase } from "@/integrations/supabase/client";
import { normNome } from "@/lib/unidades";
import { formatarDataBR } from "./exporters";

export type GrupoDuplicidade = {
  paciente_id: string;
  nome_paciente: string;
  cpf: string;
  data_viagem: string;
  horario_procedimento: string;
  municipio_destino: string;
  manter_id: string;
  remover_id: string;
  manter_unidade: string;
  remover_unidade: string;
  manter_procedimento: string;
  remover_procedimento: string;
  obs_manter?: string;
  obs_remover?: string;
  cuidados_manter?: string;
  cuidados_remover?: string;
  possui_transporte_remover: boolean;
};

export async function identificarDuplicidades1008(): Promise<GrupoDuplicidade[]> {
  // 1. Buscar agendamentos do dia 10/08/2026 (ou próximos)
  // Como o usuário mencionou a importação de 10/08, vamos focar nela.
  const dataAlvo = "2026-08-10";
  
  const { data: agendamentos, error } = await supabase
    .from("agendamentos")
    .select("*")
    .eq("data_viagem", dataAlvo)
    .neq("status", "Cancelado");

  if (error) throw error;
  if (!agendamentos) return [];

  // 2. Agrupar por paciente + data + horário + município
  // Regra: registro principal é o que foi criado/atualizado por último ou especificamente pela importação
  // Como não temos um flag "importado_em_1008", vamos usar o critério de ID/Created_at se necessário,
  // mas o usuário deu o exemplo da Gleyce onde o ID novo termina em 'c4c' e o antigo em 'fe9'.
  
  const grupos = new Map<string, typeof agendamentos>();
  
  for (const a of agendamentos) {
    const key = `${a.paciente_id}|${a.data_viagem}|${a.horario_procedimento?.slice(0,5)}|${normNome(a.municipio_destino)}`;
    if (!grupos.has(key)) grupos.set(key, []);
    grupos.get(key)!.push(a);
  }

  const duplicidades: GrupoDuplicidade[] = [];

  for (const [key, lista] of grupos.entries()) {
    if (lista.length < 2) continue;

    // Se houver mais de 2, pegamos o par mais provável (o mais recente x os outros)
    // Para simplificar e seguir a regra do usuário, o "novo" é o que queremos manter.
    // Assumindo que o "novo" tem created_at mais recente.
    const ordenados = [...lista].sort((a, b) => 
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    const manter = ordenados[0];
    const outros = ordenados.slice(1);

    for (const remover of outros) {
      duplicidades.push({
        paciente_id: manter.paciente_id!,
        nome_paciente: manter.nome_paciente,
        cpf: manter.cpf,
        data_viagem: manter.data_viagem,
        horario_procedimento: manter.horario_procedimento.slice(0, 5),
        municipio_destino: manter.municipio_destino,
        manter_id: manter.id,
        remover_id: remover.id,
        manter_unidade: manter.unidade_destino,
        remover_unidade: remover.unidade_destino,
        manter_procedimento: manter.procedimento,
        remover_procedimento: remover.procedimento,
        obs_manter: manter.observacoes || undefined,
        obs_remover: remover.observacoes || undefined,
        cuidados_manter: manter.observacoes_comorbidades_transporte || undefined,
        cuidados_remover: remover.observacoes_comorbidades_transporte || undefined,
        possui_transporte_remover: !!(remover.veiculo_id || remover.motorista_id || remover.veiculo_placa)
      });
    }
  }

  return duplicidades;
}

export async function executarLimpezaDuplicidades(pares: { manter_id: string; remover_id: string }[], usuarioNome: string) {
  const { data, error } = await supabase.rpc("limpar_duplicidades_importacao_1008", {
    p_pares: pares,
    p_usuario_nome: usuarioNome
  });

  if (error) throw error;
  return data;
}
