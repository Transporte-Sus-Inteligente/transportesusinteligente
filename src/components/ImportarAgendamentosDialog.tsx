import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, Upload, Download, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  baixarInconsistencias,
  baixarModeloAgendamentos,
  gerarPreviaAgendamentos,
  importarAgendamentos,
  type PreviaImportacao,
  type RelatorioAgendamentos,
} from "@/lib/importarAgendamentos";

export function ImportarAgendamentosDialog({ open, onOpenChange, onImportado }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImportado?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [processando, setProcessando] = useState(false);
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  const [relatorio, setRelatorio] = useState<RelatorioAgendamentos | null>(null);

  if (!open) return null;

  async function processarArquivo(file: File) {
    setProcessando(true);
    setRelatorio(null);
    try {
      const p = await gerarPreviaAgendamentos(file);
      setPrevia(p);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setProcessando(false);
    }
  }

  async function confirmarImportacao() {
    if (!previa) return;
    setProcessando(true);
    try {
      const r = await importarAgendamentos(previa);
      setRelatorio(r);
      onImportado?.();
      toast.success(`${r.criados} agendamento(s) importado(s)`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setProcessando(false);
    }
  }

  function fechar() {
    setPrevia(null);
    setRelatorio(null);
    onOpenChange(false);
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">Importar agendamentos</h2>
          </div>
          <button onClick={fechar} className="p-1 rounded hover:bg-muted"><X className="h-4 w-4" /></button>
        </header>

        <div className="p-6 space-y-4 overflow-auto">
          {!previa && !relatorio && (
            <>
              <p className="text-sm text-muted-foreground">
                Selecione a planilha (.xlsx) com os agendamentos já realizados. O sistema busca cada paciente pelo CPF já cadastrado. Nenhum veículo, motorista ou acompanhante será atribuído — isso acontece depois, na Central de Despacho.
              </p>
              <div className="rounded-lg border-2 border-dashed p-8 text-center space-y-3">
                <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) processarArquivo(f);
                  }}
                />
                <button
                  onClick={() => inputRef.current?.click()}
                  disabled={processando}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  {processando ? "Processando…" : "Selecionar planilha"}
                </button>
              </div>
              <button
                onClick={baixarModeloAgendamentos}
                className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
              >
                <Download className="h-4 w-4" /> Baixar modelo
              </button>
            </>
          )}

          {previa && !relatorio && (
            <>
              <h3 className="font-semibold">Prévia da importação</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <Card label="Total de linhas" valor={previa.total} />
                <Card label="Agendamentos novos" valor={previa.novos.length} ok />
                <Card label="Duplicados (já existem)" valor={previa.duplicados.length} warn />
                <Card label="Pacientes não cadastrados" valor={previa.pacientes_nao_cadastrados.length} warn />
                <Card label="Linhas inválidas" valor={previa.invalidos.length} warn />
              </div>

              {previa.pacientes_nao_cadastrados.length > 0 && (
                <ListaLinhas titulo="Pacientes não cadastrados" itens={previa.pacientes_nao_cadastrados} />
              )}
              {previa.invalidos.length > 0 && (
                <ListaLinhas titulo="Linhas inválidas" itens={previa.invalidos} />
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  onClick={confirmarImportacao}
                  disabled={processando || previa.novos.length === 0}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {processando ? "Importando…" : `Confirmar importação de ${previa.novos.length} agendamento(s)`}
                </button>
                {(previa.pacientes_nao_cadastrados.length + previa.invalidos.length + previa.duplicados.length) > 0 && (
                  <button
                    onClick={() => baixarInconsistencias(previa)}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
                  >
                    <Download className="h-4 w-4" /> Baixar inconsistências
                  </button>
                )}
                <button onClick={() => setPrevia(null)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm hover:bg-muted">
                  Cancelar
                </button>
              </div>
            </>
          )}

          {relatorio && (
            <>
              <div className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-5 w-5" />
                <h3 className="font-semibold">Importação concluída</h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <Card label="Criados" valor={relatorio.criados} ok />
                <Card label="Duplicados evitados" valor={relatorio.duplicados_evitados} />
                <Card label="Pacientes não cadastrados" valor={relatorio.pacientes_nao_cadastrados} warn />
                <Card label="Linhas inválidas" valor={relatorio.invalidos} warn />
                <Card label="Sem veículo" valor={relatorio.sem_veiculo} />
                <Card label="Sem motorista" valor={relatorio.sem_motorista} />
              </div>
              <p className="text-xs text-muted-foreground">
                Os agendamentos criados ficaram aguardando organização da Logística.
              </p>
              {relatorio.erros.length > 0 && (
                <div className="rounded-lg border bg-destructive/5 p-3 text-xs space-y-1">
                  <div className="font-semibold text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Erros:</div>
                  {relatorio.erros.slice(0, 10).map((e) => (
                    <div key={e.linha}>Linha {e.linha} · {e.cpf}: {e.motivo}</div>
                  ))}
                </div>
              )}
              <button onClick={fechar} className="h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold">
                Fechar
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Card({ label, valor, ok, warn }: { label: string; valor: number; ok?: boolean; warn?: boolean }) {
  const cls = ok ? "border-success/40 bg-success/5" : warn && valor > 0 ? "border-warning/40 bg-warning/5" : "";
  return (
    <div className={`rounded-lg border p-3 ${cls}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold">{valor}</div>
    </div>
  );
}

function ListaLinhas({ titulo, itens }: { titulo: string; itens: { linha: number; cpf: string; nome_arquivo?: string; motivo?: string }[] }) {
  return (
    <details className="rounded-lg border bg-muted/30">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{titulo} ({itens.length})</summary>
      <div className="p-3 space-y-1 text-xs max-h-40 overflow-auto">
        {itens.slice(0, 100).map((l) => (
          <div key={l.linha}>Linha {l.linha} · {l.nome_arquivo ?? "(sem nome)"} · CPF {l.cpf} — {l.motivo}</div>
        ))}
        {itens.length > 100 && <div className="text-muted-foreground">…e mais {itens.length - 100}</div>}
      </div>
    </details>
  );
}
