import { supabase } from "@/integrations/supabase/client";
import { saveAs } from "file-saver";
import * as XLSX from "xlsx";
import { toast } from "sonner";

export interface BackupStatus {
  pacientes: number;
  agendamentos: number;
  unidades: number;
  loading: boolean;
  error?: string;
}

export const runBackupAndDiagnostic = async (onProgress?: (status: BackupStatus) => void) => {
  const status: BackupStatus = {
    pacientes: 0,
    agendamentos: 0,
    unidades: 0,
    loading: true,
  };

  try {
    onProgress?.({ ...status });

    // 1. Fetch Pacientes
    const { data: pacientes, error: pacError } = await supabase
      .from("pacientes")
      .select("*");
    
    if (pacError) throw pacError;
    status.pacientes = pacientes?.length || 0;
    onProgress?.({ ...status });

    // 2. Fetch Agendamentos
    const { data: agendamentos, error: ageError } = await supabase
      .from("agendamentos")
      .select("*");
    
    if (ageError) throw ageError;
    status.agendamentos = agendamentos?.length || 0;
    onProgress?.({ ...status });

    // 3. Fetch Unidades
    const { data: unidades, error: uniError } = await supabase
      .from("unidades_saude")
      .select("*");
    
    if (uniError) throw uniError;
    status.unidades = unidades?.length || 0;
    onProgress?.({ ...status });

    // 4. Export to Excel
    const wb = XLSX.utils.book_new();

    if (pacientes && pacientes.length > 0) {
      const wsPac = XLSX.utils.json_to_sheet(pacientes);
      XLSX.utils.book_append_sheet(wb, wsPac, "Pacientes");
    }

    if (agendamentos && agendamentos.length > 0) {
      const wsAge = XLSX.utils.json_to_sheet(agendamentos);
      XLSX.utils.book_append_sheet(wb, wsAge, "Agendamentos");
    }

    if (unidades && unidades.length > 0) {
      const wsUni = XLSX.utils.json_to_sheet(unidades);
      XLSX.utils.book_append_sheet(wb, wsUni, "Unidades");
    }

    const excelBuffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const blob = new Blob([excelBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    saveAs(blob, `BACKUP_COMPLETO_${new Date().toISOString().split('T')[0]}.xlsx`);

    toast.success("Backup e Diagnóstico concluídos com sucesso!");
    return { pacientes, agendamentos, unidades };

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
