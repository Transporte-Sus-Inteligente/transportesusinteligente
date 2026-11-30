import { useRef, useState, useMemo } from "react";
import { toast } from "sonner";
import { 
  FileSpreadsheet, Upload, Download, X, AlertTriangle, 
  CheckCircle2, ChevronRight, ChevronLeft, Map, Table, 
  AlertCircle, Info, Loader2, Save
} from "lucide-react";
import {
  CAMPOS_SISTEMA,
  sugerirMapeamento,
  processarArquivoImportacao,
  executarImportacaoFinal,
  baixarModeloImportacao,
  gerarRelatorioFinal,
  type LinhaValidada
} from "@/lib/importarAgendamentos";
import { cn } from "@/lib/utils";

type Step = "UPLOAD" | "MAPPING" | "PREVIEW" | "REPORT";

export function ImportarAgendamentosDialog({ open, onOpenChange, onImportado }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImportado?: () => void;
}) {
  const [step, setStep] = useState<Step>("UPLOAD");
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validadas, setValidadas] = useState<LinhaValidada[]>([]);
  const [loading, setLoading] = useState(false);
  const [resultado, setResultado] = useState<any>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setLoading(true);
    try {
      const XLSX = await import("xlsx");
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(ws, { header: 1 });
      const fileHeaders = (json[0] as string[]) || [];
      
      setFile(f);
      setHeaders(fileHeaders);
      setMapping(sugerirMapeamento(fileHeaders));
      setStep("MAPPING");
    } catch (err) {
      toast.error("Erro ao ler o arquivo.");
    } finally {
      setLoading(false);
    }
  }

  async function handleProcessar() {
    if (!file) return;
    setLoading(true);
    try {
      const p = await processarArquivoImportacao(file, mapping);
      setValidadas(p);
      setStep("PREVIEW");
    } catch (err) {
      toast.error("Erro ao processar arquivo.");
    } finally {
      setLoading(false);
    }
  }

  async function handleImportar() {
    setLoading(true);
    try {
      const res = await executarImportacaoFinal(validadas);
      setResultado(res);
      setStep("REPORT");
      onImportado?.();
      toast.success(`${res.criados} agendamentos importados.`);
    } catch (err) {
      toast.error("Erro na importação final.");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setStep("UPLOAD");
    setFile(null);
    setHeaders([]);
    setMapping({});
    setValidadas([]);
    setResultado(null);
  }

  function fechar() {
    reset();
    onOpenChange(false);
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col">
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">Importação de Dados</h2>
          </div>
          <button onClick={fechar} className="p-1 rounded hover:bg-muted"><X className="h-4 w-4" /></button>
        </header>

        <div className="flex-1 overflow-auto p-6">
          {step === "UPLOAD" && (
            <div className="space-y-6">
              <div className="rounded-lg border-2 border-dashed p-12 text-center space-y-4">
                <Upload className="h-12 w-12 mx-auto text-muted-foreground" />
                <div className="space-y-1">
                  <p className="font-medium">Selecione o arquivo Excel (.xlsx)</p>
                  <p className="text-sm text-muted-foreground">Arraste e solte ou clique para buscar</p>
                </div>
                <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={onFileChange} />
                <button
                  onClick={() => inputRef.current?.click()}
                  disabled={loading}
                  className="inline-flex items-center gap-2 h-10 px-6 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  Selecionar arquivo
                </button>
              </div>
              <div className="flex items-center justify-center">
                <button
                  onClick={baixarModeloImportacao}
                  className="flex items-center gap-2 text-sm text-primary hover:underline font-medium"
                >
                  <Download className="h-4 w-4" /> Baixar modelo de importação (.xlsx)
                </button>
              </div>
            </div>
          )}

          {step === "MAPPING" && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Map className="h-4 w-4" /> Etapa 2: Mapeamento de colunas
              </div>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 border-b">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium">Campo do sistema</th>
                      <th className="px-4 py-2 text-left font-medium">Coluna na planilha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {CAMPOS_SISTEMA.map((field) => (
                      <tr key={field.key}>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2">
                            {field.label}
                            {field.required && <span className="text-destructive">*</span>}
                          </div>
                        </td>
                        <td className="px-4 py-2">
                          <select
                            className="w-full h-8 px-2 rounded border bg-background text-xs"
                            value={mapping[field.key] || ""}
                            onChange={(e) => setMapping(s => ({ ...s, [field.key]: e.target.value }))}
                          >
                            <option value="">(Não mapeado)</option>
                            {headers.map(h => <option key={h} value={h}>{h}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setStep("UPLOAD")} className="h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
                  Voltar
                </button>
                <button
                  onClick={handleProcessar}
                  disabled={loading || CAMPOS_SISTEMA.filter(f => f.required).some(f => !mapping[f.key])}
                  className="inline-flex items-center gap-2 h-10 px-6 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Validar dados
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === "PREVIEW" && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Table className="h-4 w-4" /> Etapa 3: Prévia e validação ({validadas.length} linhas)
                </div>
                <div className="flex gap-3 text-xs">
                  <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3 w-3" /> {validadas.filter(v => v.status === "valido").length} válidos</span>
                  <span className="flex items-center gap-1 text-warning"><AlertCircle className="h-3 w-3" /> {validadas.filter(v => v.status === "aviso").length} avisos</span>
                  <span className="flex items-center gap-1 text-destructive"><X className="h-3 w-3" /> {validadas.filter(v => v.status === "erro").length} erros</span>
                </div>
              </div>

              <div className="rounded-lg border overflow-hidden max-h-[50vh] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 border-b sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Linha</th>
                      <th className="px-3 py-2 text-left font-medium">Paciente</th>
                      <th className="px-3 py-2 text-left font-medium">Data/Hora</th>
                      <th className="px-3 py-2 text-left font-medium">Local</th>
                      <th className="px-3 py-2 text-left font-medium">Situação</th>
                      <th className="px-3 py-2 text-left font-medium">Mensagens</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {validadas.map((v) => (
                      <tr key={v.id} className={cn(
                        v.status === "erro" ? "bg-destructive/5" : v.status === "aviso" ? "bg-warning/5" : ""
                      )}>
                        <td className="px-3 py-2 text-muted-foreground">{v.linhaOrigem}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col">
                            <span className="font-semibold">{v.paciente.nome}</span>
                            <span className="text-[10px] font-mono">{v.paciente.cpf}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          {v.agendamento.data_viagem.split('-').reverse().join('/')} {v.agendamento.horario_procedimento}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col">
                            <span>{v.agendamento.unidade_destino}</span>
                            <span className="text-[10px] text-muted-foreground uppercase">{v.agendamento.municipio_destino}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex gap-1">
                            {v.pacienteStatus === "novo" && <span className="px-1.5 py-0.5 rounded bg-info/15 text-info text-[9px] font-bold">NOVO</span>}
                            {v.pacienteStatus === "existente" && <span className="px-1.5 py-0.5 rounded bg-success/15 text-success text-[9px] font-bold">EXISTENTE</span>}
                            {v.pacienteStatus === "divergente" && <span className="px-1.5 py-0.5 rounded bg-warning/15 text-warning text-[9px] font-bold">DIVERGENTE</span>}
                            {v.agendamentoStatus === "duplicado_banco" && <span className="px-1.5 py-0.5 rounded bg-destructive/15 text-destructive text-[9px] font-bold">DUPLICADO</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2 max-w-[200px]">
                          <div className="flex flex-col gap-0.5">
                            {v.mensagens.map((m, i) => (
                              <span key={i} className="text-[10px] text-muted-foreground leading-tight">• {m}</span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center">
                <button onClick={() => setStep("MAPPING")} className="h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
                  Voltar
                </button>
                <div className="flex gap-2">
                  <button
                    onClick={handleImportar}
                    disabled={loading || validadas.filter(v => v.status === "valido" || v.status === "aviso").length === 0}
                    className="inline-flex items-center gap-2 h-10 px-6 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Confirmar e Importar {validadas.filter(v => v.status !== "erro" && v.agendamentoStatus === "novo").length} registros
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === "REPORT" && (
            <div className="space-y-6 text-center py-8">
              <div className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-success/10 text-success mb-2">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-bold">Importação concluída!</h3>
                <p className="text-muted-foreground">O processo foi finalizado com sucesso.</p>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-2xl mx-auto">
                <ResultCard label="Total processado" valor={validadas.length} />
                <ResultCard label="Criados" valor={resultado?.criados || 0} ok />
                <ResultCard label="Pacientes Novos" valor={resultado?.pacientesNovos || 0} />
                <ResultCard label="Erros na gravação" valor={resultado?.erros?.length || 0} warn />
              </div>

              <div className="flex flex-col items-center gap-4 pt-4">
                <button
                  onClick={() => gerarRelatorioFinal(validadas, resultado)}
                  className="inline-flex items-center gap-2 text-sm text-primary hover:underline font-medium"
                >
                  <Download className="h-4 w-4" /> Baixar relatório final (.xlsx)
                </button>
                <button
                  onClick={fechar}
                  className="h-10 px-8 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ResultCard({ label, valor, ok, warn }: { label: string; valor: number; ok?: boolean; warn?: boolean }) {
  return (
    <div className={cn(
      "rounded-xl border p-4 text-center space-y-1",
      ok ? "bg-success/5 border-success/20" : warn && valor > 0 ? "bg-destructive/5 border-destructive/20" : "bg-muted/30"
    )}>
      <div className="text-2xl font-bold">{valor}</div>
      <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">{label}</div>
    </div>
  );
}
