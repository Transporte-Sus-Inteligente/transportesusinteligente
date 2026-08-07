import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  listarVeiculos, criarVeiculo, atualizarVeiculo, alternarAtivo, removerVeiculo,
  CAPACIDADE_POR_TIPO, TIPO_LABEL, calcularOcupacao,
  type Veiculo, type TipoVeiculo,
} from "@/lib/veiculos";
import { listarAgendamentos } from "@/lib/agendamentos";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { Truck, Plus, Pencil, Save, X, Trash2, Power, Lock, History, ClipboardList } from "lucide-react";
import { HistoricoVeiculoTab } from "@/components/HistoricoVeiculoTab";

export const Route = createFileRoute("/veiculos")({
  head: () => ({
    meta: [
      { title: "Veículos — Transporte de Pacientes" },
      { name: "description", content: "Cadastro e controle de veículos da frota." },
    ],
  }),
  component: VeiculosPage,
});

function VeiculosPage() {
  const { loading, isAdmin, isLogistica, isAprovado } = useAuth();
  if (loading) return <div className="p-10 text-sm text-muted-foreground">Carregando…</div>;
  if (!isAprovado || !(isAdmin || isLogistica)) {
    return (
      <div className="p-10 max-w-md mx-auto text-center space-y-2">
        <Lock className="h-8 w-8 mx-auto text-muted-foreground" />
        <h2 className="font-semibold">Acesso restrito</h2>
        <p className="text-sm text-muted-foreground">Apenas Administrador ou Logística podem acessar o cadastro de veículos.</p>
      </div>
    );
  }
  const qc = useQueryClient();
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: agendamentos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const [editing, setEditing] = useState<Veiculo | null>(null);
  const [creating, setCreating] = useState(false);
  const [historicoVeiculo, setHistoricoVeiculo] = useState<Veiculo | null>(null);


  const hoje = new Date().toISOString().slice(0, 10);
  const ocupacaoHoje = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calcularOcupacao>>();
    for (const v of veiculos) {
      const lista = agendamentos.filter((a) => a.veiculo_id === v.id && a.data_viagem === hoje);
      map.set(v.id, calcularOcupacao(v, lista));
    }
    return map;
  }, [veiculos, agendamentos, hoje]);

  async function toggleAtivo(v: Veiculo) {
    try {
      await alternarAtivo(v.id, !v.ativo);
      qc.invalidateQueries({ queryKey: ["veiculos"] });
      toast.success(`Veículo ${!v.ativo ? "ativado" : "desativado"}.`);
    } catch (e) { toast.error((e as Error).message); }
  }

  async function excluir(v: Veiculo) {
    if (!confirm(`Excluir o veículo ${v.nome} (${v.placa})?`)) return;
    try {
      await removerVeiculo(v.id);
      qc.invalidateQueries({ queryKey: ["veiculos"] });
      toast.success("Veículo excluído.");
    } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <>
      <PageHeader
        title="Veículos"
        description={`${veiculos.length} veículos cadastrados · ${veiculos.filter((v) => v.ativo).length} ativos`}
        actions={
          <button onClick={() => setCreating(true)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
            <Plus className="h-4 w-4" /> Novo veículo
          </button>
        }
      />

      <div className="p-8 space-y-4">
        {veiculos.length === 0 && (
          <div className="rounded-xl border bg-card p-12 text-center">
            <Truck className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <p className="text-sm text-muted-foreground">Nenhum veículo cadastrado.</p>
          </div>
        )}

        {veiculos.length > 0 && (
          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="hidden md:grid grid-cols-[1.6fr_1fr_0.9fr_1.2fr_1.4fr_0.9fr_auto] gap-3 px-4 py-2 text-[11px] uppercase tracking-wide text-muted-foreground bg-muted/40 border-b">
              <div>Tipo / Identificação</div>
              <div>Placa</div>
              <div>Capacidade</div>
              <div>Situação</div>
              <div>Motorista</div>
              <div>Ocupação hoje</div>
              <div className="text-right">Ações</div>
            </div>
            <ul className="divide-y">
              {veiculos.map((v) => {
                const oc = ocupacaoHoje.get(v.id);
                const pct = oc ? Math.min(100, (oc.ocupados / oc.capacidade) * 100) : 0;
                return (
                  <li
                    key={v.id}
                    className={`grid grid-cols-1 md:grid-cols-[1.6fr_1fr_0.9fr_1.2fr_1.4fr_0.9fr_auto] gap-3 items-center px-4 py-3 text-sm hover:bg-muted/30 ${!v.ativo ? "opacity-60" : ""}`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium flex items-center gap-2 truncate">
                        <Truck className="h-4 w-4 text-primary shrink-0" />
                        <span className="truncate">{v.nome}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">{TIPO_LABEL[v.tipo as TipoVeiculo]}</div>
                    </div>
                    <div className="font-mono text-xs">{v.placa}</div>
                    <div className="text-xs">{v.capacidade} lugares</div>
                    <div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${v.ativo ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}>
                        {v.ativo ? "ATIVO" : "INATIVO"}
                      </span>
                    </div>
                    <div className="text-xs min-w-0">
                      <div className="truncate">{v.motorista_nome || <span className="text-muted-foreground">—</span>}</div>
                      <div className="text-[11px] text-muted-foreground truncate">{v.motorista_telefone || ""}</div>
                    </div>
                    <div className="text-xs">
                      {oc ? (
                        <>
                          <div className="font-mono">{oc.ocupados}/{oc.capacidade}</div>
                          <div className="h-1.5 rounded-full bg-muted overflow-hidden mt-1">
                            <div
                              className={`h-full ${oc.alerta === "LOTADO" ? "bg-destructive" : oc.alerta === "POUCAS_VAGAS" ? "bg-warning" : "bg-success"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setHistoricoVeiculo(v)} className="inline-flex items-center justify-center h-8 w-8 rounded hover:bg-muted text-info" title="Histórico e Intercorrências">
                        <History className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setEditing(v)} className="inline-flex items-center justify-center h-8 w-8 rounded hover:bg-primary-soft text-primary" title="Editar">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => toggleAtivo(v)} className="inline-flex items-center justify-center h-8 w-8 rounded hover:bg-muted" title={v.ativo ? "Desativar" : "Ativar"}>
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => excluir(v)} className="inline-flex items-center justify-center h-8 w-8 rounded hover:bg-destructive/10 text-destructive" title="Excluir">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>


      {historicoVeiculo && (
        <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={() => setHistoricoVeiculo(null)}>
          <div className="bg-card rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <header className="px-6 py-4 border-b flex items-center justify-between">
              <div>
                <h2 className="font-semibold flex items-center gap-2">
                  <Truck className="h-5 w-5 text-primary" /> Histórico Operacional: {historicoVeiculo.nome}
                </h2>
                <p className="text-[11px] text-muted-foreground uppercase tracking-wider">{historicoVeiculo.placa}</p>
              </div>
              <button onClick={() => setHistoricoVeiculo(null)} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
            </header>
            <div className="p-6 overflow-y-auto">
              <HistoricoVeiculoTab veiculoId={historicoVeiculo.id} veiculoNome={historicoVeiculo.nome} />
            </div>
            <footer className="px-6 py-3 border-t bg-muted/20 flex justify-end">
              <button onClick={() => setHistoricoVeiculo(null)} className="h-9 px-4 rounded border text-sm font-semibold">Fechar</button>
            </footer>
          </div>
        </div>
      )}

      {(creating || editing) && (
        <VeiculoDialog
          veiculo={editing}
          onClose={() => { setCreating(false); setEditing(null); qc.invalidateQueries({ queryKey: ["veiculos"] }); }}
        />
      )}
    </>
  );
}

function VeiculoDialog({ veiculo, onClose }: { veiculo: Veiculo | null; onClose: () => void }) {
  const [tipo, setTipo] = useState<TipoVeiculo>((veiculo?.tipo as TipoVeiculo) ?? "VAN");
  const [nome, setNome] = useState(veiculo?.nome ?? "");
  const [placa, setPlaca] = useState(veiculo?.placa ?? "");
  const [motorista, setMotorista] = useState(veiculo?.motorista_nome ?? "");
  const [telefone, setTelefone] = useState(veiculo?.motorista_telefone ?? "");
  const [ativo, setAtivo] = useState(veiculo?.ativo ?? true);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!nome.trim() || !placa.trim()) { toast.error("Nome e placa são obrigatórios."); return; }
    setSaving(true);
    try {
      if (veiculo) {
        await atualizarVeiculo(veiculo.id, {
          tipo, nome, placa,
          motorista_nome: motorista || null,
          motorista_telefone: telefone || null,
          ativo,
        });
        toast.success("Veículo atualizado.");
      } else {
        await criarVeiculo({
          tipo, nome, placa,
          motorista_nome: motorista || null,
          motorista_telefone: telefone || null,
          ativo,
        });
        toast.success("Veículo cadastrado.");
      }
      onClose();
    } catch (e) {
      toast.error((e as Error).message || "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-xl max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <h2 className="font-semibold">{veiculo ? "Editar veículo" : "Novo veículo"}</h2>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>
        <div className="p-6 space-y-4 text-sm">
          <Lbl label="Tipo do veículo">
            <select className="i" value={tipo} onChange={(e) => setTipo(e.target.value as TipoVeiculo)}>
              {(["VAN","CARRO_PASSEIO","AMBULANCIA","ONIBUS","MICRO_ONIBUS","CARRO_ASSISTENCIA","CARRO_SUBSTITUTO"] as TipoVeiculo[]).map((t) => (
                <option key={t} value={t}>{TIPO_LABEL[t]}</option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground mt-1">Capacidade automática: <strong>{CAPACIDADE_POR_TIPO[tipo]} lugares</strong></p>
          </Lbl>
          <div className="grid grid-cols-2 gap-3">
            <Lbl label="Nome / identificação"><input className="i" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Van Sprinter 01" /></Lbl>
            <Lbl label="Placa"><input className="i" value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder="ABC1D23" /></Lbl>
            <Lbl label="Motorista"><input className="i" value={motorista} onChange={(e) => setMotorista(e.target.value)} /></Lbl>
            <Lbl label="Telefone do motorista"><input className="i" value={telefone} onChange={(e) => setTelefone(e.target.value)} /></Lbl>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
            Veículo ativo
          </label>
        </div>
        <footer className="px-6 py-4 border-t flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
          <button onClick={save} disabled={saving} className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2">
            <Save className="h-4 w-4" />{saving ? "Salvando…" : "Salvar"}
          </button>
        </footer>
        <style>{`
          .i { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.875rem; background:var(--color-background); outline:none; }
          .i:focus { border-color: var(--color-primary); }
        `}</style>
      </div>
    </div>
  );
}

function Lbl({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}
