import { supabase } from "@/integrations/supabase/client";
import { normNome } from "@/lib/unidades";
import type { Agendamento } from "./agendamentos";

export interface GrupoDuplicidade {
  manter_id: string;
  remover_id: string;
  nome_paciente: string;
  cpf: string;
  data_viagem: string;
  horario_procedimento: string;
  municipio_destino: string;
  manter_unidade: string;
  remover_unidade: string;
  manter_procedimento: string;
  remover_procedimento: string;
  obs_remover?: string;
  cuidados_remover?: string;
  possui_transporte_remover: boolean;
  motivo: string;
}

/**
 * Identifica duplicidades criadas especificamente pela falha de deduplicação na importação de 10/08.
 * Critério: Mesmo CPF, Mesma Data, Mesmo Horário (HH:mm), Independente de grafia de Unidade.
 */
export async function identificarDuplicidades1008(): Promise<GrupoDuplicidade[]> {
  const { data: rows, error } = await supabase
    .from("agendamentos")
    .select("*")
    .gte("data_viagem", "2026-08-10")
    .neq("status", "Cancelado")
    .order("data_viagem", { ascending: true })
    .order("horario_procedimento", { ascending: true });

  if (error) throw error;
  if (!rows || (rows as any[]).length === 0) return [];

  const grupos: GrupoDuplicidade[] = [];
  const mapGrupos = new Map<string, Agendamento[]>();
  
  (rows as any[]).forEach(r => {
    if (!r.cpf || !r.data_viagem || !r.horario_procedimento) return;
    const hora = r.horario_procedimento.slice(0, 5);
    const chave = `${r.cpf}|${r.data_viagem}|${hora}`;
    if (!mapGrupos.has(chave)) mapGrupos.set(chave, []);
    mapGrupos.get(chave)!.push(r);
  });

  for (const [, itens] of mapGrupos.entries()) {
    if (itens.length < 2) continue;

    const ordenados = [...itens].sort((a, b) => {
      const aTemCarro = a.veiculo_id || a.veiculo_placa ? 1 : 0;
      const bTemCarro = b.veiculo_id || b.veiculo_placa ? 1 : 0;
      if (aTemCarro !== bTemCarro) return bTemCarro - aTemCarro;
      const aData = new Date(a.created_at || 0).getTime();
      const bData = new Date(b.created_at || 0).getTime();
      return bData - aData; 
    });

    const manter = ordenados[0];
    for (let i = 1; i < ordenados.length; i++) {
      const remover = ordenados[i];
      const possuiTransporte = !!(remover.veiculo_id || remover.veiculo_placa || remover.motorista_id);

      grupos.push({
        manter_id: manter.id,
        remover_id: remover.id,
        nome_paciente: manter.nome_paciente || "",
        cpf: manter.cpf || "",
        data_viagem: manter.data_viagem!,
        horario_procedimento: manter.horario_procedimento!,
        municipio_destino: manter.municipio_destino || "",
        manter_unidade: manter.unidade_destino || "",
        remover_unidade: remover.unidade_destino || "",
        manter_procedimento: manter.procedimento || "",
        remover_procedimento: remover.procedimento || "",
        obs_remover: remover.observacoes || undefined,
        cuidados_remover: remover.observacoes_comorbidades_transporte || undefined,
        possui_transporte_remover: possuiTransporte,
        motivo: normNome(manter.unidade_destino) === normNome(remover.unidade_destino) 
          ? "Identidade exata" 
          : "Divergência de grafia"
      });
    }
  }

  return grupos;
}

/**
 * Executa a limpeza transacional via RPC
 */
export async function executarLimpezaDuplicidades(pares: { manter_id: string; remover_id: string }[], usuario: string) {
  const { data, error } = await supabase.rpc("limpar_duplicidades_importacao_1008" as any, {
    p_pares: pares,
    p_usuario_nome: usuario
  });

  if (error) throw error;
  return data;
}
