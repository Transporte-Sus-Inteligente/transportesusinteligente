import { useRef, useState, useMemo } from "react";
import { toast } from "sonner";
import { 
  FileSpreadsheet, Download, X, AlertTriangle, 
  CheckCircle2, AlertCircle, Loader2, Save, Trash2, Info
} from "lucide-react";
import { cn } from "@/lib/utils";
import * as XLSX from "xlsx";
import { 
  identificarDuplicidades1008, 
  executarLimpezaDuplicidades, 
  type GrupoDuplicidade 
} from "@/lib/limpezaDuplicidades";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getUsuarioAtual } from "@/lib/agendamentos";

export function LimpezaDuplicidadesDialog({ open, onOpenChange }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const qc = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<"PREVIEW" | "RESULT">("PREVIEW");
  const [resultado, setResultado] = useState<{ removidos: number; bloqueados: number } | null>(null);

  const { data: duplicidades = [], isLoading: carregandoDuplicidades } = useQuery({
    queryKey: ["auditoria-duplicidades-1008"],
    queryFn: identificarDuplicidades1008,
    enabled: open && step === "PREVIEW"
  });

  if (!open) return null;

  async function handleLimpeza() {
    if (duplicidades.length === 0) return;
    
    const confirmacao = window.confirm(
      `ATENÇÃO: Você está prestes a remover ${duplicidades.length} registros duplicados.\n\n` +
      `Os agendamentos antigos serão deletados e as observações substantivas serão migradas para os novos registros.\n\n` +
      `NENHUM paciente será excluído.\n\n` +
      `Deseja continuar?`
    );

    if (!confirmacao) return;

    setLoading(true);
    try {
      const usuario = await getUsuarioAtual();
      const pares = duplicidades.map(d => ({
        manter_id: d.manter_id,
        remover_id: d.remover_id
      }));

      const res = await executarLimpezaDuplicidades(pares, usuario);
      // O Supabase RPC retorna o objeto direto ou um erro. A tipagem do gerador pode estar defasada.
      const castedRes = res as unknown as { removidos: number; bloqueados: number };
      setResultado(castedRes);
      setStep("RESULT");
      qc.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success(`${castedRes.removidos} duplicidades limpas com sucesso.`);
    } catch (err) {
      toast.error("Erro ao executar limpeza: " + (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function exportarPrevia() {
    const ws = XLSX.utils.json_to_sheet(duplicidades.map(d => ({
      "Paciente": d.nome_paciente,
      "CPF": d.cpf,
      "Data": d.data_viagem.split('-').reverse().join('/'),
      "Horário": d.horario_procedimento,
      "Município": d.municipio_destino,
      "Unidade Manter": d.manter_unidade,
      "Unidade Remover": d.remover_unidade,
      "Proc. Manter": d.manter_procedimento,
      "Proc. Remover": d.remover_procedimento,
      "Obs Remover": d.obs_remover || "",
      "Cuidados Remover": d.cuidados_remover || "",
      "ID Manter": d.manter_id,
      "ID Remover": d.remover_id
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Prévia Limpeza");
    XLSX.writeFile(wb, "previa_limpeza_duplicidades_1008.xlsx");
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col">
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-warning" />
            <h2 className="text-lg font-semibold">Limpeza de Duplicidades (Importação 10/08)</h2>
          </div>
          <button onClick={() => onOpenChange(false)} className="p-1 rounded hover:bg-muted"><X className="h-4 w-4" /></button>
        </header>

        <div className="flex-1 overflow-auto p-6">
          {step === "PREVIEW" && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h3 className="font-medium text-warning flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4" /> 
                    Auditoria de Pares Duplicados
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Localizamos registros que compartilham Paciente, Data, Horário e Município.
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold">{duplicidades.length}</div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground">Grupos Confirmados</div>
                </div>
              </div>

              {carregandoDuplicidades ? (
                <div className="py-20 text-center space-y-4">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="text-muted-foreground">Analisando base de dados...</p>
                </div>
              ) : duplicidades.length === 0 ? (
                <div className="py-20 text-center border-2 border-dashed rounded-lg">
                  <CheckCircle2 className="h-12 w-12 mx-auto text-success mb-2" />
                  <p className="font-medium">Nenhuma duplicidade encontrada para as regras atuais.</p>
                </div>
              ) : (
                <div className="rounded-lg border overflow-hidden max-h-[40vh] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 border-b sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Paciente</th>
                        <th className="px-3 py-2 text-left font-medium">Data/Hora</th>
                        <th className="px-3 py-2 text-left font-medium">Unidade Principal</th>
                        <th className="px-3 py-2 text-left font-medium">Unidade Redundante</th>
                        <th className="px-3 py-2 text-left font-medium text-center">Info Extra?</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {duplicidades.map((d, i) => (
                        <tr key={i} className={d.possui_transporte_remover ? "bg-destructive/5" : ""}>
                          <td className="px-3 py-2">
                            <div className="font-medium">{d.nome_paciente}</div>
                            <div className="text-[10px] text-muted-foreground font-mono">{d.cpf}</div>
                          </td>
                          <td className="px-3 py-2">
                            {d.data_viagem.split('-').reverse().join('/')} {d.horario_procedimento}
                          </td>
                          <td className="px-3 py-2">
                            <div className="truncate max-w-[150px]" title={d.manter_unidade}>{d.manter_unidade}</div>
                            <div className="text-[9px] text-primary">{d.manter_procedimento}</div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="truncate max-w-[150px] text-muted-foreground" title={d.remover_unidade}>{d.remover_unidade}</div>
                            <div className="text-[9px] text-muted-foreground">{d.remover_procedimento}</div>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <div className="flex items-center justify-center gap-2">
                              {(d.obs_remover || d.cuidados_remover) && (
                                <span title="Informações serão mescladas">
                                  <Info className="h-3 w-3 text-info" />
                                </span>
                              )}
                              {d.possui_transporte_remover && (
                                <span title="Possui transporte - será ignorado">
                                  <AlertCircle className="h-3 w-3 text-destructive" />
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-between items-center">
                <button 
                  onClick={exportarPrevia} 
                  disabled={duplicidades.length === 0}
                  className="inline-flex items-center gap-2 text-sm text-primary hover:underline font-medium disabled:opacity-50"
                >
                  <Download className="h-4 w-4" /> Exportar lista de auditoria (.xlsx)
                </button>
                <div className="flex gap-2">
                  <button 
                    onClick={() => onOpenChange(false)} 
                    className="h-10 px-6 rounded-lg border text-sm font-semibold hover:bg-muted"
                  >
                    Fechar
                  </button>
                  <button
                    onClick={handleLimpeza}
                    disabled={loading || duplicidades.length === 0}
                    className="inline-flex items-center gap-2 h-10 px-8 rounded-lg bg-warning text-warning-foreground font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    Executar Limpeza de {duplicidades.length} Registros
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === "RESULT" && resultado && (
            <div className="space-y-6 text-center py-8">
              <div className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-success/10 text-success mb-2">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-bold">Limpeza Concluída!</h3>
                <p className="text-muted-foreground text-sm max-w-md mx-auto">
                  A auditoria e remoção de registros redundantes foi finalizada com sucesso, preservando a integridade da base.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 max-w-sm mx-auto">
                <div className="rounded-xl border p-4 text-center bg-success/5 border-success/20">
                  <div className="text-2xl font-bold">{resultado.removidos}</div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground">Removidos</div>
                </div>
                <div className="rounded-xl border p-4 text-center bg-muted/30">
                  <div className="text-2xl font-bold">{resultado.bloqueados}</div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground">Bloqueados/Pulos</div>
                </div>
              </div>

              <div className="pt-4">
                <button
                  onClick={() => onOpenChange(false)}
                  className="h-10 px-12 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90"
                >
                  Concluir
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
