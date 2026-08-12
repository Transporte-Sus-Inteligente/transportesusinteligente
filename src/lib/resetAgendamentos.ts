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
  historicoRemovido: number;
  trechosRemovidos: number;
  success: boolean;
  message?: string;
}

/**
 * Realiza o reset controlado dos agendamentos conforme regras da Etapa 2.
 * A tabela de pacientes e unidades é preservada.
 * Dependências operacionais (histórico e trechos) são removidas em cascata (pelo banco) ou manualmente.
 */
export async function executarResetAgendamentos(): Promise<ResetStats> {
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

    // 2. Coletar contagens ANTES
    const { count: countAg } = await supabase.from("agendamentos").select("*", { count: "exact", head: true });
    const { count: countPa } = await supabase.from("pacientes").select("*", { count: "exact", head: true });
    const { count: countUn } = await supabase.from("unidades_saude").select("*", { count: "exact", head: true });
    const { count: countHi } = await supabase.from("historico_alteracoes").select("*", { count: "exact", head: true });
    const { count: countTr } = await supabase.from("transportes_hemodialise_trechos").select("*", { count: "exact", head: true });

    stats.agendamentosAntes = countAg || 0;
    stats.pacientesAntes = countPa || 0;
    stats.unidadesAntes = countUn || 0;
    stats.historicoRemovido = countHi || 0; // Será removido por cascata
    stats.trechosRemovidos = countTr || 0;   // Será removido por cascata

    if (stats.agendamentosAntes === 0) {
      throw new Error("Não existem agendamentos para resetar.");
    }

    // 3. Execução do Reset via RPC segura
    const { data, error } = await supabase.rpc("reset_agendamentos_controlado" as any, { 
      p_simular: simular 
    });

    if (error) throw error;

    const result = data as any;
    
    // 4. Mapear resultados da RPC
    stats.agendamentosAntes = result.agendamentos_antes;
    stats.agendamentosRemovidos = result.agendamentos_removidos;
    stats.pacientesAntes = result.pacientes_antes;
    stats.pacientesDepois = result.pacientes_preservados;
    stats.unidadesAntes = result.unidades_antes;
    stats.unidadesDepois = result.unidades_preservadas;
    stats.simulacao = result.simulacao;
    
    // 5. Coletar contagens reais pós-execução (se não for simulação)
    if (!simular) {
      const { count: countAgPost } = await supabase.from("agendamentos").select("*", { count: "exact", head: true });
      stats.agendamentosDepois = countAgPost || 0;
    } else {
      stats.agendamentosDepois = stats.agendamentosAntes;
    }
    const { count: countPaPost } = await supabase.from("pacientes").select("*", { count: "exact", head: true });
    const { count: countUnPost } = await supabase.from("unidades_saude").select("*", { count: "exact", head: true });

    stats.agendamentosDepois = countAgPost || 0;
    stats.pacientesDepois = countPaPost || 0;
    stats.unidadesDepois = countUnPost || 0;
    stats.agendamentosRemovidos = stats.agendamentosAntes - stats.agendamentosDepois;
    stats.pacientesExcluidos = stats.pacientesAntes - stats.pacientesDepois;

    // 5. Validação da Regra Absoluta
    if (stats.pacientesDepois !== stats.pacientesAntes) {
      // Isso teoricamente não aconteceria se a RPC falhasse, mas é a proteção adicional do item 7
      throw new Error(`CRÍTICO: Divergência na contagem de pacientes! Antes: ${stats.pacientesAntes}, Depois: ${stats.pacientesDepois}.`);
    }

    if (stats.unidadesDepois !== stats.unidadesAntes) {
       throw new Error(`Divergência na contagem de unidades! Antes: ${stats.unidadesAntes}, Depois: ${stats.unidadesDepois}.`);
    }

    stats.success = true;
    stats.message = "Reset concluído com sucesso. Pacientes e Unidades preservados.";
    toast.success(stats.message);
    
    return stats;

  } catch (error: any) {
    console.error("Erro no reset:", error);
    stats.success = false;
    stats.message = error.message;
    toast.error(`Falha no reset: ${error.message}`);
    return stats;
  }
}
