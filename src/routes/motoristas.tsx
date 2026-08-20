import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  listarMotoristas, criarMotorista, atualizarMotorista,
  alternarAtivoMotorista, excluirMotorista, formatarCPFMot,
  type Motorista,
} from "@/lib/motoristas";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { User, Plus, Pencil, Save, X, Trash2, Power, Search, History } from "lucide-react";
import { HistoricoMotoristaTab } from "@/components/HistoricoMotoristaTab";

export const Route = createFileRoute("/motoristas")({
  head: () => ({
    meta: [
      { title: "Motoristas — Transporte de Pacientes" },
      { name: "description", content: "Cadastro de motoristas para vínculo com viagens." },
    ],
  }),
  component: MotoristasPage,
});

function MotoristasPage() {
  const { isAdmin, isLogistica } = useAuth();
  const podeEditar = isAdmin || isLogistica;
  const qc = useQueryClient();
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const [editing, setEditing] = useState<Motorista | null>(null);
  const [creating, setCreating] = useState(false);
  const [historicoMotorista, setHistoricoMotorista] = useState<Motorista | null>(null);
  const [busca, setBusca] = useState("");
  const [mostrarInativos, setMostrarInativos] = useState(true);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qd = q.replace(/\D/g, "");
    return motoristas.filter((m) => {
      if (!mostrarInativos && !m.ativo) return false;
      if (!q) return true;
      const cpfDig = (m.cpf ?? "").replace(/\D/g, "");
      return (
        m.nome.toLowerCase().includes(q) ||
        (qd && cpfDig.includes(qd)) ||
        (m.cnh ?? "").toLowerCase().includes(q)
      );
    });
  }, [motoristas, busca, mostrarInativos]);

  async function toggleAtivo(m: Motorista) {
    try {
      await alternarAtivoMotorista(m.id, !m.ativo);
      qc.invalidateQueries({ queryKey: ["motoristas"] });
      toast.success(`Motorista ${!m.ativo ? "reativado" : "inativado"}.`);
    } catch (e) { toast.error((e as Error).message); }
  }

  async function excluir(m: Motorista) {
    if (!confirm(`Excluir o motorista ${m.nome}?`)) return;
    try {
      await excluirMotorista(m.id);
      qc.invalidateQueries({ queryKey: ["motoristas"] });
      toast.success("Motorista excluído.");
    } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <>
      <PageHeader
        title="Motoristas"
        description="Cadastro de motoristas — vinculados à viagem do dia, não ao veículo."
        actions={
          podeEditar ? (
            <button onClick={() => setCreating(true)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-primary text-primary-foreground text-xs">
              <Plus className="h-3.5 w-3.5" /> Novo motorista
            </button>
          ) : null
        }
      />
      <div className="p-8 space-y-4">
        <div className="rounded-xl border bg-card p-3 flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-64">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              placeholder="Buscar por nome, CPF ou CNH"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full h-9 pl-7 pr-3 text-sm border rounded bg-background"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs">
            <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} />
            Mostrar inativos
          </label>
          <span className="text-xs text-muted-foreground ml-auto">{filtradas.length} motorista(s)</span>
        </div>

        {filtradas.length === 0 ? (
          <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
            Nenhum motorista encontrado.
          </div>
        ) : (
          <div className="rounded-xl border bg-card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2">Nome</th>
                  <th className="text-left px-4 py-2 w-40">CPF</th>
                  <th className="text-left px-4 py-2 w-32">CNH</th>
                  <th className="text-left px-4 py-2 w-40">Telefone</th>
                  <th className="text-left px-4 py-2 w-24">Status</th>
                  <th className="text-right px-4 py-2 w-48">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((m) => (
                  <tr key={m.id} className="border-t">
                    <td className="px-4 py-3">
                      <div className="font-medium flex items-center gap-2"><User className="h-3.5 w-3.5 text-muted-foreground" />{m.nome}</div>
                      {m.observacoes && <div className="text-[11px] text-muted-foreground">{m.observacoes}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{m.cpf ? formatarCPFMot(m.cpf) : "—"}</td>
                    <td className="px-4 py-3 text-xs">{m.matricula || "—"}</td>
                    <td className="px-4 py-3 font-mono text-xs">{m.cnh || "—"}</td>
                    <td className="px-4 py-3 text-xs">{m.telefone || "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] px-2 py-1 rounded-full font-bold uppercase ${m.ativo ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}>
                        {m.ativo ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {podeEditar && (
                        <div className="inline-flex gap-1">
                          <button onClick={() => setHistoricoMotorista(m)} className="p-1.5 rounded hover:bg-muted text-info" title="Histórico de Viagens"><History className="h-3.5 w-3.5" /></button>
                          <button onClick={() => setEditing(m)} className="p-1.5 rounded hover:bg-muted text-primary" title="Editar"><Pencil className="h-3.5 w-3.5" /></button>
                          <button onClick={() => toggleAtivo(m)} className="p-1.5 rounded hover:bg-muted" title={m.ativo ? "Inativar" : "Reativar"}><Power className="h-3.5 w-3.5" /></button>
                          {isAdmin && (
                            <button onClick={() => excluir(m)} className="p-1.5 rounded hover:bg-destructive/10 text-destructive" title="Excluir"><Trash2 className="h-3.5 w-3.5" /></button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {historicoMotorista && (
        <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={() => setHistoricoMotorista(null)}>
          <div className="bg-card rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <header className="px-6 py-4 border-b flex items-center justify-between">
              <div>
                <h2 className="font-semibold flex items-center gap-2">
                  <User className="h-5 w-5 text-primary" /> Histórico do Motorista: {historicoMotorista.nome}
                </h2>
                <p className="text-[11px] text-muted-foreground uppercase tracking-wider">{historicoMotorista.cpf ? formatarCPFMot(historicoMotorista.cpf) : "Sem CPF"}</p>
              </div>
              <button onClick={() => setHistoricoMotorista(null)} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
            </header>
            <div className="p-6 overflow-y-auto">
              <HistoricoMotoristaTab motoristaId={historicoMotorista.id} />
            </div>
            <footer className="px-6 py-3 border-t bg-muted/20 flex justify-end">
              <button onClick={() => setHistoricoMotorista(null)} className="h-9 px-4 rounded border text-sm font-semibold">Fechar</button>
            </footer>
          </div>
        </div>
      )}

      {(creating || editing) && podeEditar && (
        <MotoristaDialog
          motorista={editing}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={() => { qc.invalidateQueries({ queryKey: ["motoristas"] }); setCreating(false); setEditing(null); }}
        />
      )}
    </>
  );
}

function MotoristaDialog({ motorista, onClose, onSaved }: { motorista: Motorista | null; onClose: () => void; onSaved: () => void }) {
  const [nome, setNome] = useState(motorista?.nome ?? "");
  const [cpf, setCpf] = useState(motorista?.cpf ? formatarCPFMot(motorista.cpf) : "");
  const [cnh, setCnh] = useState(motorista?.cnh ?? "");
  const [matricula, setMatricula] = useState(motorista?.matricula ?? "");
  const [telefone, setTelefone] = useState(motorista?.telefone ?? "");
  const [observacoes, setObservacoes] = useState(motorista?.observacoes ?? "");
  const [ativo, setAtivo] = useState(motorista?.ativo ?? true);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!nome.trim()) { toast.error("Nome é obrigatório."); return; }
    setSaving(true);
    try {
      if (motorista) {
        await atualizarMotorista(motorista.id, { nome, cpf: cpf || null, cnh: cnh || null, matricula: matricula || null, telefone: telefone || null, observacoes: observacoes || null, ativo });
        toast.success("Motorista atualizado.");
      } else {
        await criarMotorista({ nome, cpf: cpf || null, cnh: cnh || null, matricula: matricula || null, telefone: telefone || null, observacoes: observacoes || null, ativo });
        toast.success("Motorista cadastrado.");
      }
      onSaved();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card text-foreground rounded-xl shadow-xl w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <header className="px-5 py-3 border-b flex items-center justify-between">
          <h2 className="font-semibold text-sm">{motorista ? "Editar motorista" : "Novo motorista"}</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </header>
        <div className="p-5 space-y-3 text-sm">
          <Field label="Nome *"><input className="i" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="CPF"><input className="i" value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00" /></Field>
            <Field label="CNH"><input className="i" value={cnh} onChange={(e) => setCnh(e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Matrícula"><input className="i" value={matricula} onChange={(e) => setMatricula(e.target.value)} /></Field>
            <Field label="Telefone"><input className="i" value={telefone} onChange={(e) => setTelefone(e.target.value)} /></Field>
          </div>
          <Field label="Observações"><textarea className="i min-h-16" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} /></Field>
          <label className="inline-flex items-center gap-2 text-xs">
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
            Motorista ativo
          </label>
        </div>
        <footer className="px-5 py-3 border-t flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-3 rounded border text-xs">Cancelar</button>
          <button onClick={save} disabled={saving} className="h-9 px-3 rounded bg-primary text-primary-foreground text-xs inline-flex items-center gap-1.5 disabled:opacity-50">
            <Save className="h-3.5 w-3.5" /> {saving ? "Salvando…" : "Salvar"}
          </button>
        </footer>
        <style>{`.i { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.8125rem; background:var(--color-background); outline:none; } .i:focus { border-color: var(--color-primary); }`}</style>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] uppercase tracking-wide text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}
