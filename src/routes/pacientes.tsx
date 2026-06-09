import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import {
  baixarModeloPlanilhaPacientes,
  deletarPaciente,
  formatarCPF,
  historicoPaciente,
  importarPlanilhaPacientes,
  listarPacientes,
  upsertPaciente,
  type Paciente,
  type PacienteInsert,
  type RelatorioImportacao,
} from "@/lib/pacientes";
import {
  encerrarComorbidade,
  excluirComorbidade,
  listarComorbidades,
  reabrirComorbidade,
  registrarComorbidade,
  type ComorbidadeRow,
} from "@/lib/comorbidades";
import { useAuth } from "@/lib/auth";
import { CalendarPlus, FileSpreadsheet, FileText, Plus, RotateCcw, Search, StopCircle, Trash2, Upload, X, Pencil } from "lucide-react";

function fmtDataBR(d?: string | null) {
  if (!d) return "—";
  return d.slice(0, 10).split("-").reverse().join("/");
}

export const Route = createFileRoute("/pacientes")({
  head: () => ({
    meta: [
      { title: "Base de Pacientes — Transporte de Pacientes" },
      { name: "description", content: "Cadastro único de pacientes para agendamento rápido." },
    ],
  }),
  component: PacientesPage,
});

const vazio: PacienteInsert = {
  nome: "", cpf: "", cns: "", data_nascimento: null, telefone: "",
  cep: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "",
  comorbidades: "", observacoes: "",
};

function PacientesPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { isAdmin } = useAuth();
  const [termo, setTermo] = useState("");
  const [editing, setEditing] = useState<(PacienteInsert & { id?: string }) | null>(null);
  const [historico, setHistorico] = useState<Paciente | null>(null);
  const [relatorio, setRelatorio] = useState<RelatorioImportacao | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: pacientes = [], isFetching } = useQuery({
    queryKey: ["pacientes", termo],
    queryFn: () => listarPacientes(termo),
  });

  const salvarMut = useMutation({
    mutationFn: upsertPaciente,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pacientes"] });
      toast.success("Paciente salvo.");
      setEditing(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: deletarPaciente,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pacientes"] });
      toast.success("Paciente removido.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function onArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    toast.info("Importando planilha…");
    try {
      const r = await importarPlanilhaPacientes(f);
      setRelatorio(r);
      qc.invalidateQueries({ queryKey: ["pacientes"] });
      toast.success(`Importação concluída: ${r.criados} criados, ${r.atualizados} atualizados.`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <PageHeader
        title="Base de Pacientes"
        description={`${pacientes.length} paciente(s) encontrado(s)${isFetching ? " · buscando…" : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setEditing({ ...vazio })} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <Plus className="h-4 w-4" /> Novo Paciente
            </button>
            <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90">
              <Upload className="h-4 w-4" /> Importar Planilha
            </button>
            <button onClick={baixarModeloPlanilhaPacientes} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <FileSpreadsheet className="h-4 w-4" /> Modelo
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onArquivo} />
          </div>
        }
      />

      <div className="p-8 space-y-5">
        <div className="rounded-xl border bg-card p-4 flex items-center gap-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Buscar por nome, CPF ou Cartão SUS…"
            className="flex-1 h-10 bg-transparent outline-none text-sm"
          />
        </div>

        {relatorio && (
          <div className="rounded-xl border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Relatório da última importação</h3>
              <button onClick={() => setRelatorio(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex gap-6 text-sm">
              <span><strong className="text-success">{relatorio.criados}</strong> criados</span>
              <span><strong className="text-info">{relatorio.atualizados}</strong> atualizados</span>
              <span><strong className="text-destructive">{relatorio.ignorados}</strong> ignorados</span>
            </div>
            {relatorio.erros.length > 0 && (
              <details>
                <summary className="text-xs cursor-pointer text-muted-foreground">Ver linhas com erro</summary>
                <ul className="text-xs mt-2 space-y-1 max-h-48 overflow-auto">
                  {relatorio.erros.map((e, i) => (
                    <li key={i}>Linha {e.linha}: {e.motivo}{e.nome ? ` — ${e.nome}` : ""}{e.cpf ? ` (CPF ${e.cpf})` : ""}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-2">Nome</th>
                <th className="text-left px-3 py-2">CPF</th>
                <th className="text-left px-3 py-2">CNS</th>
                <th className="text-left px-3 py-2">Telefone</th>
                <th className="text-left px-3 py-2">Cidade</th>
                <th className="text-left px-3 py-2">Comorbidades</th>
                <th className="text-right px-3 py-2">Ações</th>
              </tr>
            </thead>
            <tbody>
              {pacientes.map((p) => (
                <tr key={p.id} className="border-t hover:bg-muted/40">
                  <td className="px-3 py-2 font-medium">{p.nome}</td>
                  <td className="px-3 py-2 font-mono text-xs">{formatarCPF(p.cpf)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{p.cns ?? "—"}</td>
                  <td className="px-3 py-2">{p.telefone ?? "—"}</td>
                  <td className="px-3 py-2">{p.cidade ?? "—"}</td>
                  <td className="px-3 py-2 text-xs">{p.comorbidades ? <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 text-warning-foreground border border-warning/30 px-2 py-0.5">⚠ {p.comorbidades.slice(0, 40)}{p.comorbidades.length > 40 ? "…" : ""}</span> : "—"}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="inline-flex gap-1">
                      <button title="Agendar" onClick={() => nav({ to: "/novo", search: { paciente: p.id } as never })} className="p-1.5 rounded hover:bg-primary/10 text-primary"><CalendarPlus className="h-4 w-4" /></button>
                      <button title="Prontuário" onClick={() => setHistorico(p)} className="p-1.5 rounded hover:bg-info/10 text-info"><FileText className="h-4 w-4" /></button>
                      <button title="Editar" onClick={() => setEditing(p)} className="p-1.5 rounded hover:bg-muted"><Pencil className="h-4 w-4" /></button>
                      {isAdmin && (
                        <button title="Excluir" onClick={() => { if (confirm(`Excluir ${p.nome}?`)) deleteMut.mutate(p.id); }} className="p-1.5 rounded hover:bg-destructive/10 text-destructive"><Trash2 className="h-4 w-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {pacientes.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-12 text-center text-muted-foreground text-sm">Nenhum paciente encontrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && <PacienteFormModal value={editing} onClose={() => setEditing(null)} onSave={(v) => salvarMut.mutate(v)} saving={salvarMut.isPending} />}
      {historico && <HistoricoModal paciente={historico} onClose={() => setHistorico(null)} />}
    </>
  );
}

function PacienteFormModal({ value, onClose, onSave, saving }: { value: PacienteInsert & { id?: string }; onClose: () => void; onSave: (v: PacienteInsert & { id?: string }) => void; saving: boolean }) {
  const [v, setV] = useState(value);
  function up<K extends keyof PacienteInsert>(k: K, val: PacienteInsert[K]) {
    setV((s) => ({ ...s, [k]: val }));
  }
  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <h2 className="font-semibold">{value.id ? "Editar paciente" : "Novo paciente"}</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); onSave(v); }}
          className="p-6 grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          <Lbl label="Nome *" full><input required className="inp" value={v.nome ?? ""} onChange={(e) => up("nome", e.target.value)} /></Lbl>
          <Lbl label="CPF *"><input required className="inp" value={v.cpf ?? ""} onChange={(e) => up("cpf", e.target.value)} /></Lbl>
          <Lbl label="Cartão SUS"><input className="inp" value={v.cns ?? ""} onChange={(e) => up("cns", e.target.value)} /></Lbl>
          <Lbl label="Data de nascimento"><input type="date" className="inp" value={v.data_nascimento ?? ""} onChange={(e) => up("data_nascimento", e.target.value || null)} /></Lbl>
          <Lbl label="Telefone"><input className="inp" value={v.telefone ?? ""} onChange={(e) => up("telefone", e.target.value)} /></Lbl>
          <Lbl label="CEP"><input className="inp" value={v.cep ?? ""} onChange={(e) => up("cep", e.target.value)} /></Lbl>
          <Lbl label="Logradouro" full><input className="inp" value={v.logradouro ?? ""} onChange={(e) => up("logradouro", e.target.value)} /></Lbl>
          <Lbl label="Número"><input className="inp" value={v.numero ?? ""} onChange={(e) => up("numero", e.target.value)} /></Lbl>
          <Lbl label="Complemento"><input className="inp" value={v.complemento ?? ""} onChange={(e) => up("complemento", e.target.value)} /></Lbl>
          <Lbl label="Bairro"><input className="inp" value={v.bairro ?? ""} onChange={(e) => up("bairro", e.target.value)} /></Lbl>
          <Lbl label="Cidade"><input className="inp" value={v.cidade ?? ""} onChange={(e) => up("cidade", e.target.value)} /></Lbl>
          <Lbl label="Estado"><input className="inp" value={v.estado ?? ""} onChange={(e) => up("estado", e.target.value)} /></Lbl>
          <Lbl label="Comorbidades" full><textarea className="inp min-h-16" value={v.comorbidades ?? ""} onChange={(e) => up("comorbidades", e.target.value)} /></Lbl>
          <Lbl label="Observações" full><textarea className="inp min-h-16" value={v.observacoes ?? ""} onChange={(e) => up("observacoes", e.target.value)} /></Lbl>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded border text-sm">Cancelar</button>
            <button type="submit" disabled={saving} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60">{saving ? "Salvando…" : "Salvar"}</button>
          </div>
          <style>{`.inp { width:100%; height:2.5rem; padding:0 .75rem; border:1px solid var(--color-border); border-radius:.5rem; background:var(--color-card); font-size:.875rem; } textarea.inp { padding:.5rem .75rem; height:auto; }`}</style>
        </form>
      </div>
    </div>
  );
}

function Lbl({ label, full, children }: { label: string; full?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${full ? "md:col-span-2" : ""}`}>
      <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}

function HistoricoModal({ paciente, onClose }: { paciente: Paciente; onClose: () => void }) {
  const { data = [], isFetching } = useQuery({
    queryKey: ["historico-paciente", paciente.id],
    queryFn: () => historicoPaciente(paciente),
  });
  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Histórico de {paciente.nome}</h2>
            <p className="text-xs text-muted-foreground">{data.length} agendamento(s){isFetching ? " · buscando…" : ""}</p>
          </div>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="p-6">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th className="text-left py-1">Data</th><th className="text-left">Hora</th><th className="text-left">Procedimento</th><th className="text-left">Destino</th><th className="text-left">Status</th></tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="py-1.5">{r.data_viagem.split("-").reverse().join("/")}</td>
                  <td>{r.horario_procedimento.slice(0,5)}</td>
                  <td>{r.procedimento}</td>
                  <td>{r.municipio_destino} · {r.unidade_destino}</td>
                  <td className="text-xs">{r.status}</td>
                </tr>
              ))}
              {data.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">Sem agendamentos.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
