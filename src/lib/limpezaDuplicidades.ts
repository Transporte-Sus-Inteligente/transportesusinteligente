import { supabase } from "@/integrations/supabase/client";
import { normNome } from "@/lib/unidades";
import type { Agendamento } from "./agendamentos";

export interface ParDuplicidade {
  manter: Agendamento;
  remover: Agendamento;
  motivo: string;
}

/**
 * Identifica duplicidades criadas especificamente pela falha de deduplicação na importação de 10/08.
 * Critério: Mesmo CPF, Mesma Data, Mesmo Horário (HH:mm), Independente de grafia de Unidade.
 * Filtra apenas agendamentos com data >= 2026-08-10 para focar na limpeza solicitada.
 */
export async function identificarDuplicidades1008() {
  // 1. Buscar agendamentos do período crítico (ou próximos)
  const { data: rows, error } = await supabase
    .from("agendamentos")
    .select("*")
    .gte("data_viagem", "2026-08-10")
    .neq("status", "Cancelado")
    .order("data_viagem", { ascending: true })
    .order("horario_procedimento", { ascending: true });

  if (error) throw error;
  if (!rows || rows.length === 0) return [];

  const pares: ParDuplicidade[] = [];
  const processados = new Set<string>();

  // 2. Agrupar por Paciente + Data + Horário (HH:mm)
  const grupos = new Map<string, Agendamento[]>();
  
  rows.forEach(r => {
    if (!r.cpf || !r.data_viagem || !r.horario_procedimento) return;
    
    const hora = r.horario_procedimento.slice(0, 5);
    const chave = `${r.cpf}|${r.data_viagem}|${hora}`;
    
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(r);
  });

  // 3. Analisar grupos para encontrar duplicidades reais
  for (const [chave, itens] of grupos.entries()) {
    if (itens.length < 2) continue;

    // Ordenar: O mais recente (importado em 10/08 ou depois) costuma ser o 'manter'
    // Se um tem veículo e outro não, o com veículo é prioridade 'manter'
    const ordenados = [...itens].sort((a, b) => {
      const aTemCarro = a.veiculo_id || a.veiculo_placa ? 1 : 0;
      const bTemCarro = b.veiculo_id || b.veiculo_placa ? 1 : 0;
      if (aTemCarro !== bTemCarro) return bTemCarro - aTemCarro;
      
      const aData = new Date(a.created_at || 0).getTime();
      const bData = new Date(b.created_at || 0).getTime();
      return bData - aData; // O mais novo primeiro
    });

    const manter = ordenados[0];
    for (let i = 1; i < ordenados.length; i++) {
      const remover = ordenados[i];
      
      // Só sugerir remoção se o 'remover' NÃO tiver veículo/motorista
      if (remover.veiculo_id || remover.veiculo_placa || remover.motorista_id) {
        continue; 
      }

      pares.push({
        manter,
        remover,
        motivo: normNome(manter.unidade_destino) === normNome(remover.unidade_destino) 
          ? "Identidade exata de horário/unidade" 
          : `Divergência de grafia: "${remover.unidade_destino}" vs "${manter.unidade_destino}"`
      });
    }
  }

  return pares;
}

/**
 * Executa a limpeza transacional via RPC
 */
export async function executarLimpezaDuplicidades(pares: { manter_id: string; remover_id: string }[]) {
  const { data: userData } = await supabase.auth.getUser();
  const usuario = userData.user?.email || "Admin";

  const { data, error } = await supabase.rpc("limpar_duplicidades_importacao_1008", {
    p_pares: pares,
    p_usuario_nome: usuario
  });

  if (error) throw error;
  return data as { removidos: number; bloqueados: number; detalhes: any[] };
}
