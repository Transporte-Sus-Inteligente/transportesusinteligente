import { useState, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Upload, Check, AlertCircle, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { upsertCepsReferencia, registrarImportacaoCep, corrigirPacientesPorCeps } from "@/lib/ceps.functions";

interface ImportarCepsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function ImportarCepsDialog({ open, onOpenChange, onSuccess }: ImportarCepsDialogProps) {
  const [loading, setLoading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<any[]>([]);
  const [reconcileAfter, setReconcileAfter] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function reset() {
    setFile(null);
    setData([]);
    setLoading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setLoading(true);

    try {
      const reader = new FileReader();
      reader.onload = (evt) => {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: "binary" });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const jsonData = XLSX.utils.sheet_to_json(ws);
        setData(jsonData);
        setLoading(false);
      };
      reader.readAsBinaryString(f);
    } catch (err) {
      toast.error("Erro ao ler o arquivo Excel");
      setLoading(false);
    }
  }

  async function processar() {
    if (!data.length) return;
    setLoading(true);

    try {
      // 1. Mapear dados do Excel (flexível para nomes de colunas comuns)
      const mapped = data.map((row: any) => {
        const get = (keys: string[]) => {
          const k = keys.find(key => row[key] !== undefined || row[key.toLowerCase()] !== undefined || row[key.toUpperCase()] !== undefined);
          return k ? row[k] : undefined;
        };

        return {
          cep: String(get(["CEP", "cep", "Codigo Postal"]) || "").replace(/\D/g, ""),
          logradouro: String(get(["Logradouro", "Endereco", "Rua"]) || ""),
          bairro: String(get(["Bairro", "Distrito"]) || ""),
          municipio: String(get(["Municipio", "Cidade", "Localidade"]) || ""),
          uf: String(get(["UF", "Estado"]) || ""),
          codigo_ibge: String(get(["IBGE", "Codigo IBGE"]) || ""),
          fonte_consulta: "Importação Excel",
        };
      }).filter(d => d.cep.length === 8);

      if (mapped.length === 0) {
        throw new Error("Nenhum CEP válido encontrado na planilha. Verifique se há uma coluna 'CEP' com 8 dígitos.");
      }

      // 2. Upsert na base de referência
      await upsertCepsReferencia({ data: mapped });

      // 3. Registrar a importação
      const imp = await registrarImportacaoCep({
        data: {
          arquivo_nome: file?.name || "importacao_excel.xlsx",
          total_registros: data.length,
          ceps_novos: mapped.length,
          ceps_atualizados: 0,
          detalhes: { mapped_count: mapped.length }
        }
      });

      toast.success(`${mapped.length} CEPs importados com sucesso.`);

      // 4. Se solicitado, rodar a reconciliação nos pacientes
      if (reconcileAfter && imp) {
        toast.info("Iniciando reconciliação automática de endereços...");
        await corrigirPacientesPorCeps({ data: { importacaoId: imp.id } });
      }

      onSuccess();
      onOpenChange(false);
      reset();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!loading) onOpenChange(v); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Importar Base de CEP</DialogTitle>
          <DialogDescription>
            Envie uma planilha Excel com as colunas: CEP, Logradouro, Bairro, Município e UF.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          <div 
            onClick={() => !loading && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${file ? "border-success bg-success/5" : "border-muted hover:border-primary/50"}`}
          >
            <input 
              ref={fileInputRef}
              type="file" 
              accept=".xlsx,.xls" 
              className="hidden" 
              onChange={handleFile}
              disabled={loading}
            />
            {loading ? (
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="h-8 w-8 text-primary animate-spin" />
                <span className="text-sm text-muted-foreground">Lendo arquivo…</span>
              </div>
            ) : file ? (
              <div className="flex flex-col items-center gap-2">
                <Check className="h-8 w-8 text-success" />
                <span className="text-sm font-semibold">{file.name}</span>
                <span className="text-xs text-muted-foreground">{data.length} linhas detectadas</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="h-8 w-8 text-muted-foreground" />
                <span className="text-sm font-medium">Clique ou arraste o arquivo</span>
                <span className="text-xs text-muted-foreground">Formatos aceitos: .xlsx, .xls</span>
              </div>
            )}
          </div>

          {data.length > 0 && !loading && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-info/10 border border-info/20 text-xs text-info">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <div>
                O sistema irá atualizar os endereços dos pacientes que possuam um CEP correspondente a esta lista.
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input 
              type="checkbox" 
              id="reconcile" 
              checked={reconcileAfter} 
              onChange={(e) => setReconcileAfter(e.target.checked)}
              className="rounded border-muted text-primary focus:ring-primary"
            />
            <label htmlFor="reconcile" className="text-sm cursor-pointer">Corrigir endereços de pacientes agora</label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancelar
          </Button>
          <Button 
            onClick={processar} 
            disabled={loading || !data.length}
            className="bg-primary text-primary-foreground"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <FileSpreadsheet className="h-4 w-4 mr-2" />}
            Confirmar Importação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
