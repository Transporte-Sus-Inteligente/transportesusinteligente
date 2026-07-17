import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, Upload, Download, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  aplicarImportacaoSusCpf,
  baixarInconsistenciasSusCpf,
  gerarPreviaSusCpf,
  type PreviaSusCpf,
  type RelatorioSusCpf,
  type LinhaPrevia,
} from "@/lib/importarSusCpf";

export function ImportarSusCpfDialog({ open, onOpenChange, onImportado }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImportado?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [processando, setProcessando] = useState(false);
  const [previa, setPrevia] = useState<PreviaSusCpf | null>(null);
  const [rel, setRel] = useState<RelatorioSusCpf | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  if (!open) return null;

  async function processar(file: File) {
    setProcessando(true); setRel(null);
    try { setPrevia(await gerarPreviaSusCpf(file)); }
    catch (e) { toast.error((e as Error).message); }
    finally { setProcessando(false); }
  }

  async function confirmar() {
    if (!previa || confirmando) return;
    setConfirmando(true);
    try {
      const r = await aplicarImportacaoSusCpf(previa);
      setRel(r);
      onImportado?.();
      toast.success(`${r.atualizados} atualizado(s) · ${r.novosCriados} novo(s)`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setConfirmando(false); }
  }

  function fechar() { setPrevia(null); setRel(null); onOpenChange(false); }

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border rounded-xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col">
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">Importar SUS × CPF</h2>
          </div>
          <button onClick={fechar} className="p-1 rounded hover:bg-muted"><X className="h-4 w-4" /></button>
        </header>

        <div className="p-6 space-y-4 overflow-auto">
          {!previa && !rel && (
            <>
              <p className="text-sm text-muted-foreground">
                Atualiza pacientes existentes (localizados por CPF ou Cartão SUS) e cadastra novos apenas quando todos os campos mínimos estiverem completos. Nada é gravado antes da sua confirmação.
              </p>
              <div className="rounded-lg border-2 border-dashed p-8 text-center space-y-3">
                <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
                <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) processar(f); }} />
                <button onClick={() => inputRef.current?.click()} disabled={processando}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
                  <Upload className="h-4 w-4" />
                  {processando ? "Analisando…" : "Selecionar SUS x CPF.xlsx"}
                </button>
              </div>
            </>
          )}

          {previa && !rel && (
            <>
              <h3 className="font-semibold">Prévia — nenhum dado foi gravado</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card label="Linhas lidas" v={previa.totalLinhas} />
                <Card label="Únicos após dedup." v={previa.unicosAposDedup} />
                <Card label="Duplicidades consolidadas" v={previa.duplicidadesConsolidadas} />
                <Card label="Encontrados por CPF" v={previa.encontradosPorCpf} />
                <Card label="Encontrados por SUS" v={previa.encontradosPorSus} />
                <Card label="Atualizações" v={previa.atualizacoes.length} ok />
                <Card label="Novos completos" v={previa.novosCompletos.length} ok />
                <Card label="Novos incompletos" v={previa.novosIncompletos.length} warn />
                <Card label="Sem identificador" v={previa.ignorados.length} warn />
                <Card label="Conflitos bloqueados" v={previa.conflitos.length} warn />
              </div>

              <Lista titulo="Atualizações previstas" itens={previa.atualizacoes} mostrarAlteracoes />
              <Lista titulo="Novos cadastros completos" itens={previa.novosCompletos} />
              <Lista titulo="Novos incompletos (não serão cadastrados)" itens={previa.novosIncompletos} />
              <Lista titulo="Sem identificador válido" itens={previa.ignorados} />
              <Lista titulo="Conflitos bloqueados" itens={previa.conflitos} />

              <div className="flex flex-wrap gap-2 pt-2">
                <button onClick={confirmar} disabled={confirmando || (previa.atualizacoes.length + previa.novosCompletos.length === 0)}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
                  {confirmando ? "Aplicando…" : `Confirmar atualização e inclusão (${previa.atualizacoes.length} + ${previa.novosCompletos.length})`}
                </button>
                {(previa.novosIncompletos.length + previa.ignorados.length + previa.conflitos.length) > 0 && (
                  <button onClick={() => baixarInconsistenciasSusCpf(previa)}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
                    <Download className="h-4 w-4" /> Baixar inconsistências
                  </button>
                )}
                <button onClick={() => setPrevia(null)} className="h-10 px-4 rounded-lg border text-sm hover:bg-muted">Cancelar</button>
              </div>
            </>
          )}

          {rel && (
            <>
              <div className="flex items-center gap-2 text-success"><CheckCircle2 className="h-5 w-5" /><h3 className="font-semibold">Importação concluída</h3></div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card label="Atualizados" v={rel.atualizados} ok />
                <Card label="Novos criados" v={rel.novosCriados} ok />
                <Card label="Ignorados incompletos" v={rel.ignoradosIncompletos} warn />
                <Card label="Conflitos" v={rel.conflitos} warn />
              </div>
              {rel.erros.length > 0 && (
                <div className="rounded-lg border bg-destructive/5 p-3 text-xs space-y-1">
                  <div className="font-semibold text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Erros:</div>
                  {rel.erros.slice(0, 20).map((e) => <div key={e.linha}>Linha {e.linha} · {e.nome}: {e.motivo}</div>)}
                </div>
              )}
              <button onClick={fechar} className="h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold">Fechar</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Card({ label, v, ok, warn }: { label: string; v: number; ok?: boolean; warn?: boolean }) {
  const cls = ok ? "border-success/40 bg-success/5" : warn && v > 0 ? "border-warning/40 bg-warning/5" : "";
  return (
    <div className={`rounded-lg border p-3 ${cls}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold">{v}</div>
    </div>
  );
}

function Lista({ titulo, itens, mostrarAlteracoes }: { titulo: string; itens: LinhaPrevia[]; mostrarAlteracoes?: boolean }) {
  if (itens.length === 0) return null;
  return (
    <details className="rounded-lg border bg-muted/30">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{titulo} ({itens.length})</summary>
      <div className="p-3 space-y-2 text-xs max-h-72 overflow-auto">
        {itens.slice(0, 200).map((l) => (
          <div key={`${l.linha}-${l.nome}`} className="border rounded p-2 bg-background">
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <span className="font-medium">L{l.linha}</span>
              <span>{l.nome || "(sem nome)"}</span>
              <span className="text-muted-foreground">CPF {l.cpfMasc}</span>
              <span className="text-muted-foreground">SUS {l.susMasc}</span>
              {l.chave && <span className="text-primary">via {l.chave.toUpperCase()}</span>}
            </div>
            {mostrarAlteracoes && l.alteracoes.length > 0 && (
              <table className="mt-2 w-full text-[11px]">
                <thead className="text-muted-foreground"><tr><th className="text-left">Campo</th><th className="text-left">Atual</th><th className="text-left">Novo</th></tr></thead>
                <tbody>{l.alteracoes.map((a) => <tr key={a.campo}><td>{a.campo}</td><td>{a.atual}</td><td className="text-success">{a.novo}</td></tr>)}</tbody>
              </table>
            )}
            {mostrarAlteracoes && l.alteracoes.length === 0 && <div className="mt-1 text-muted-foreground">Sem alterações — dados já estão preenchidos.</div>}
            {l.faltantes.length > 0 && <div className="mt-1 text-warning">Faltam: {l.faltantes.join(", ")}</div>}
            {l.motivo && <div className="mt-1 text-muted-foreground">{l.motivo}</div>}
            {l.avisos.length > 0 && <div className="mt-1 text-warning">Avisos: {l.avisos.join("; ")}</div>}
          </div>
        ))}
        {itens.length > 200 && <div className="text-muted-foreground">…e mais {itens.length - 200}</div>}
      </div>
    </details>
  );
}
