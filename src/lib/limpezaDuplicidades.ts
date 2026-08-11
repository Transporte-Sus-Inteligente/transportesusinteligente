import { supabase } from "@/integrations/supabase/client";
import { normNome } from "@/lib/unidades";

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
  const dataAlvo = "2026-08-10";
  
  const { data: agendamentos, error } = await supabase
    .from("agendamentos")
    .select("*")
    .eq("data_viagem", dataAlvo)
    .neq("status", "Cancelado");

  if (error) throw error;
  if (!agendamentos) return [];

  const grupos = new Map<string, typeof agendamentos>();
  
  for (const a of agendamentos) {
    const key = `${a.paciente_id}|${a.data_viagem}|${a.horario_procedimento?.slice(0,5)}|${normNome(a.municipio_destino)}`;
    if (!grupos.has(key)) grupos.set(key, []);
    grupos.get(key)!.push(a);
  }

  const duplicidades: GrupoDuplicidade[] = [];

  for (const [key, lista] of grupos.entries()) {
    if (lista.length < 2) continue;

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
  // Use any to bypass strict type checking for the RPC name since the types are not updated
  const { data, error } = await (supabase.rpc as any)("limpar_duplicidades_importacao_1008", {
    p_pares: pares,
    p_usuario_nome: usuarioNome
  });

  if (error) throw error;
  return data;
}
