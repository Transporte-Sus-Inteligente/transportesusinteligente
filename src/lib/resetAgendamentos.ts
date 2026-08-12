import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface ResetStats {
  agendamentosAntes: number;
  agendamentosRemovidos: number;
  agendamentosDepois: number;
  pacientesAntes: number;
  pacientesDepois: number;
  pacientesExcluidos: number;
  unidadesAntes: number;
  unidadesDepois: number;
  historicoRemovido?: number;
  trechosRemovidos?: number;
  simulacao: boolean;
  success: boolean;
  message?: string;
}

/**
 * Realiza o reset controlado dos agendamentos conforme regras da Etapa 2.
 * A tabela de pacientes e unidades é preservada.
 */
export async function executarResetAgendamentos(simular: boolean = true): Promise<ResetStats> {
  const stats: ResetStats = {
    agendamentosAntes: 0,
    agendamentosRemovidos: 0,
    agendamentosDepois: 0,
    pacientesAntes: 0,
    pacientesDepois: 0,
    pacientesExcluidos: 0,
    unidadesAntes: 0,
    unidadesDepois: 0,
    simulacao: simular,
    success: false
  };

  try {
    // 1. Validar usuário autorizado (Admin)
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) throw new Error("Usuário não autenticado.");

    const { data: profile } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (!profile) throw new Error("Apenas administradores podem executar o reset total.");

    // 2. Execução do Reset via RPC segura
    const { data, error } = await supabase.rpc("reset_agendamentos_controlado" as any, { 
      p_simular: simular 
    });

    if (error) throw error;

    const result = data as any;
    
    // 3. Mapear resultados da RPC
    stats.agendamentosAntes = result.agendamentos_antes;
    stats.agendamentosRemovidos = result.agendamentos_removidos;
    stats.pacientesAntes = result.pacientes_antes;
    stats.pacientesDepois = result.pacientes_preservados;
    stats.unidadesAntes = result.unidades_antes;
    stats.unidadesDepois = result.unidades_preservadas;
    stats.trechosRemovidos = result.trechos_removidos;
    stats.historicoRemovido = result.historico_removido;
    stats.simulacao = result.simulacao;
    
    // 4. Coletar contagens reais pós-execução (se não for simulação) para dupla checagem
    if (!simular) {
      const { count: countAgPost } = await supabase.from("agendamentos").select("*", { count: "exact", head: true });
      stats.agendamentosDepois = countAgPost || 0;
      stats.agendamentosRemovidos = stats.agendamentosAntes - stats.agendamentosDepois;
    } else {
      stats.agendamentosDepois = stats.agendamentosAntes;
      stats.agendamentosRemovidos = 0;
    }

    const { count: countPaPost } = await supabase.from("pacientes").select("*", { count: "exact", head: true });
    const { count: countUnPost } = await supabase.from("unidades_saude").select("*", { count: "exact", head: true });

    stats.pacientesDepois = countPaPost || 0;
    stats.unidadesDepois = countUnPost || 0;
    stats.pacientesExcluidos = stats.pacientesAntes - stats.pacientesDepois;

    // 5. Validação da Regra Absoluta
    if (stats.pacientesDepois !== stats.pacientesAntes) {
      throw new Error(`CRÍTICO: Divergência na contagem de pacientes! Antes: ${stats.pacientesAntes}, Depois: ${stats.pacientesDepois}.`);
    }

    if (stats.unidadesDepois !== stats.unidadesAntes) {
       throw new Error(`Divergência na contagem de unidades! Antes: ${stats.unidadesAntes}, Depois: ${stats.unidadesDepois}.`);
    }

    stats.success = true;
    stats.message = simular ? "Simulação concluída." : "Reset concluído com sucesso.";
    
    return stats;

  } catch (error: any) {
    console.error("Erro no reset:", error);
    stats.success = false;
    stats.message = error.message;
    toast.error(`Falha no reset: ${error.message}`);
    return stats;
  }
}
