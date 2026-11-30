import { supabase } from "@/integrations/supabase/client";
import { saveAs } from "file-saver";
import { toast } from "sonner";
import { Database } from "@/integrations/supabase/types";

export interface BackupStatus {
  pacientes: number;
  pacientesTotal?: number;
  agendamentos: number;
  agendamentosTotal?: number;
  unidades: number;
  unidadesTotal?: number;
  loading: boolean;
  message?: string;
  error?: string;
}

type PublicTable = keyof Database['public']['Tables'];

/**
 * Função genérica para buscar todos os registros de uma tabela com paginação real
 */
async function fetchAll<T>(
  tableName: PublicTable,
  onProgress?: (count: number, total: number) => void
): Promise<T[]> {
  // 1. Obter contagem exata
  const { count, error: countError } = await supabase
    .from(tableName)
    .select("*", { count: "exact", head: true });

  if (countError) throw countError;
  const total = count || 0;
  
  if (total === 0) return [];

  const results: T[] = [];
  const pageSize = 1000;
  let from = 0;

  while (from < total) {
    const to = from + pageSize - 1;
    const { data, error } = await supabase
      .from(tableName)
      .select("*")
      .range(from, to)
      .order('created_at' as any, { ascending: true }); // Type cast para contornar limitações de tipo se necessário

    if (error) throw error;
    if (data) {
      results.push(...(data as any[]));
      from += pageSize;
      onProgress?.(results.length, total);
    } else {
      break;
    }
  }

  return results;
}

function normalize(str: string) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

export const runBackupAndDiagnostic = async (onProgress?: (status: BackupStatus) => void) => {
  const XLSX = await import("xlsx");
  const status: BackupStatus = {
    pacientes: 0,
    agendamentos: 0,
    unidades: 0,
    loading: true,
    message: "Iniciando backup completo...",
  };

  try {
    onProgress?.({ ...status });

    // 1. Fetch Pacientes
    status.message = "Buscando pacientes...";
    const pacientes = await fetchAll<any>("pacientes", (count, total) => {
      status.pacientes = count;
      status.pacientesTotal = total;
      onProgress?.({ ...status });
    });
    status.pacientes = pacientes.length;
    onProgress?.({ ...status });

    // 2. Fetch Agendamentos
    status.message = "Buscando agendamentos...";
    const agendamentos = await fetchAll<any>("agendamentos", (count, total) => {
      status.agendamentos = count;
      status.agendamentosTotal = total;
      onProgress?.({ ...status });
    });
    status.agendamentos = agendamentos.length;
    onProgress?.({ ...status });

    // 3. Fetch Unidades
    status.message = "Buscando unidades...";
    const unidades = await fetchAll<any>("unidades_saude", (count, total) => {
      status.unidades = count;
      status.unidadesTotal = total;
      onProgress?.({ ...status });
    });
    status.unidades = unidades.length;
    onProgress?.({ ...status });

    status.message = "Gerando diagnóstico...";
    onProgress?.({ ...status });

    // --- DIAGNÓSTICO DE INTEGRIDADE ---
    const pacienteIdsNoBackup = new Set(pacientes.map(p => p.id));
    const pacienteIdsNosAgendamentos = new Set(agendamentos.map(a => a.paciente_id).filter(id => !!id));
    
    const idsAusentes: string[] = [];
    pacienteIdsNosAgendamentos.forEach(id => {
      if (!pacienteIdsNoBackup.has(id)) {
        idsAusentes.push(id);
      }
    });

    // Diagnóstico de Unidades (Nomes divergentes)
    const nomesUnidadesOficiais = new Set(unidades.map(u => normalize(u.nome)));
    const divergenciasUnidades: any[] = [];
    
    agendamentos.forEach(a => {
      if (a.unidade_destino) {
        const nomeNorm = normalize(a.unidade_destino);
        if (!nomesUnidadesOficiais.has(nomeNorm)) {
          divergenciasUnidades.push({
            agendamento_id: a.id,
            paciente_nome: a.paciente_nome,
            data: a.data_viagem,
            municipio: a.municipio_destino,
            unidade_agendamento: a.unidade_destino,
            unidade_normalizada: nomeNorm
          });
        }
      }
    });

    const resumoDiagnostico = [
      { Item: "Pacientes no banco (count)", Valor: status.pacientesTotal },
      { Item: "Pacientes exportados", Valor: status.pacientes },
      { Item: "Agendamentos no banco (count)", Valor: status.agendamentosTotal },
      { Item: "Agendamentos exportados", Valor: status.agendamentos },
      { Item: "Unidades no banco (count)", Valor: status.unidadesTotal },
      { Item: "Unidades exportadas", Valor: status.unidades },
      { Item: "Paciente IDs distintos nos agendamentos", Valor: pacienteIdsNosAgendamentos.size },
      { Item: "Paciente IDs ausentes da aba Pacientes", Valor: idsAusentes.length },
      { Item: "Agendamentos com unidades não cadastradas", Valor: divergenciasUnidades.length },
      { Item: "Status de Integridade", Valor: idsAusentes.length === 0 ? "OK" : "FALHA (IDs órfãos detectados)" }
    ];

    // 4. Export to Excel
    const wb = XLSX.utils.book_new();

    // Abas de Dados
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacientes), "Pacientes");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(agendamentos), "Agendamentos");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(unidades), "Unidades");
    
    // Abas de Diagnóstico
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumoDiagnostico), "Resumo Diagnóstico");
    
    if (idsAusentes.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(idsAusentes.map(id => ({ id_ausente: id }))), "IDs Pacientes Ausentes");
    }

    if (divergenciasUnidades.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(divergenciasUnidades.slice(0, 5000)), "Divergências Unidades");
    }

    const excelBuffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const blob = new Blob([excelBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    saveAs(blob, `BACKUP_COMPLETO_${new Date().toISOString().split('T')[0]}_V2.xlsx`);

    if (idsAusentes.length > 0) {
      toast.error(`Backup concluído com alertas: ${idsAusentes.length} pacientes órfãos detectados!`);
    } else {
      toast.success("Backup e Diagnóstico completo concluídos com sucesso!");
    }

    return { 
      pacientes, 
      agendamentos, 
      unidades, 
      diagnostico: {
        totalAusentes: idsAusentes.length,
        totalDivergenciasUnidade: divergenciasUnidades.length
      }
    };

  } catch (error: any) {
    console.error("Erro no backup:", error);
    status.error = error.message;
    onProgress?.({ ...status, loading: false });
    toast.error(`Falha no backup: ${error.message}`);
    throw error;
  } finally {
    status.loading = false;
    onProgress?.({ ...status });
  }
};