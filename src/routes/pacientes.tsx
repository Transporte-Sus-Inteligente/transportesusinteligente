import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, useEffect, useMemo } from "react";
import { useEnderecoAutoFill } from "@/hooks/useEnderecoAutoFill";
import { toast } from "sonner";
import { corrigirPacientesPorCeps } from "@/lib/ceps.functions";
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
import {
  listarObservacoesPaciente,
  criarObservacaoPaciente,
  atualizarObservacaoPaciente,
  inativarObservacaoPaciente,
  type ObservacaoPaciente,
} from "@/lib/observacoesPaciente";
import {
  listarNotasInternasPaciente,
  criarNotaInternaPaciente,
  inativarNotaInternaPaciente,
  type NotaInternaPaciente,
} from "@/lib/notasInternasPaciente";
import { getAcompanhantesPreenchidos } from "@/lib/agendamentos";
import { CalendarPlus, Download, FileSpreadsheet, FileText, Plus, RotateCcw, Search, StopCircle, Trash2, Upload, X, Pencil, Lock, Users } from "lucide-react";
import { ImportarSusCpfDialog } from "@/components/ImportarSusCpfDialog";
import { contarPacientes, exportarTodosPacientesExcel } from "@/lib/exportarPacientes";

function normalizarCEP(v?: string | null) {
  return (v ?? "").replace(/\D/g, "");
}
function formatarCEP(v?: string | null) {
  const d = normalizarCEP(v);
  if (d.length !== 8) return "";
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}
function numeroInformado(v?: string | null) {
  const s = (v ?? "").trim();
  if (!s) return false;
  if (/^s\/?n$/i.test(s)) return true;
  return true;
}
type SituacaoEndereco = "completo" | "incompleto" | "sem_cep" | "cep_invalido";
function avaliarCompletudeEndereco(p: { cep?: string | null; logradouro?: string | null; numero?: string | null; bairro?: string | null }) {
  const cepDigits = normalizarCEP(p.cep);
  const cepPreenchido = cepDigits.length > 0;
  const cepValido = cepDigits.length === 8;
  const camposFaltantes: string[] = [];
  if (!cepPreenchido) camposFaltantes.push("Sem CEP");
  else if (!cepValido) camposFaltantes.push("CEP incompleto");
  if (!(p.logradouro ?? "").trim()) camposFaltantes.push("Sem logradouro");
  if (!numeroInformado(p.numero)) camposFaltantes.push("Sem número");
  if (!(p.bairro ?? "").trim()) camposFaltantes.push("Sem bairro");
  const completo = camposFaltantes.length === 0;
  let status: SituacaoEndereco = "completo";
  if (!cepPreenchido) status = "sem_cep";
  else if (!cepValido) status = "cep_invalido";
  else if (!completo) status = "incompleto";
  return { completo, camposFaltantes, cepValido, cepPreenchido, status };
}

function fmtDataHoraBR(d?: string | null) {
  if (!d) return "—";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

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
  const [filtroSituacao, setFiltroSituacao] = useState<"todos" | SituacaoEndereco | "incompleto_qualquer" | "sem_logradouro" | "sem_numero" | "sem_bairro">("todos");
  const [ordenacao, setOrdenacao] = useState<"nome" | "cep" | "situacao" | "bairro" | "incompletos_primeiro">("nome");
  const [editing, setEditing] = useState<(PacienteInsert & { id?: string }) | null>(null);
  const [historico, setHistorico] = useState<Paciente | null>(null);
  const [relatorio, setRelatorio] = useState<RelatorioImportacao | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importSusOpen, setImportSusOpen] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [progressoExport, setProgressoExport] = useState<{ carregados: number; total: number } | null>(null);

  const { data: pacientes = [], isFetching } = useQuery({
    queryKey: ["pacientes", termo],
    queryFn: () => listarPacientes(termo),
  });

  // Contagem REAL da tabela pacientes (COUNT exato, sem limite de 1.000)
  const { data: totalCadastrados = 0 } = useQuery({
    queryKey: ["pacientes-total"],
    queryFn: contarPacientes,
  });

  async function exportarTodos() {
    if (exportando) return;
    setExportando(true);
    setProgressoExport(null);
    const t = toast.loading("Preparando exportação…");
    try {
      const res = await exportarTodosPacientesExcel((carregados, total) => {
        setProgressoExport({ carregados, total });
        toast.loading(`${carregados.toLocaleString("pt-BR")} / ${total.toLocaleString("pt-BR")} pacientes carregados`, { id: t });
      });
      toast.success(`Exportação concluída: ${res.totalExportado.toLocaleString("pt-BR")} pacientes (${res.arquivo})`, { id: t });
    } catch (e) {
      toast.error((e as Error).message, { id: t });
    } finally {
      setExportando(false);
      setProgressoExport(null);
    }
  }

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
      
      // Reconciliação automática após importação
      toast.info("Corrigindo endereços via base oficial…");
      try {
        const res = await corrigirPacientesPorCeps({ data: {} });
        if (res.corrigidos > 0) {
          toast.success(`${res.corrigidos} endereços foram corrigidos automaticamente.`);
          qc.invalidateQueries({ queryKey: ["pacientes"] });
        }
      } catch (err) {
        console.error("Erro na reconciliação:", err);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  const listaFiltrada = useMemo(() => {
    const cepBusca = normalizarCEP(termo);
    const termoLower = termo.trim().toLowerCase();
    const lista = pacientes
      .map((p) => ({ p, aval: avaliarCompletudeEndereco(p) }))
      .filter(({ p, aval }) => {
        if (filtroSituacao === "completo" && aval.status !== "completo") return false;
        if (filtroSituacao === "sem_cep" && aval.status !== "sem_cep") return false;
        if (filtroSituacao === "cep_invalido" && aval.status !== "cep_invalido") return false;
        if (filtroSituacao === "incompleto_qualquer" && aval.completo) return false;
        if (filtroSituacao === "sem_logradouro" && (p.logradouro ?? "").trim()) return false;
        if (filtroSituacao === "sem_numero" && numeroInformado(p.numero)) return false;
        if (filtroSituacao === "sem_bairro" && (p.bairro ?? "").trim()) return false;
        if (cepBusca.length >= 3 && !normalizarCEP(p.cep).includes(cepBusca)) {
          if (!(p.nome ?? "").toLowerCase().includes(termoLower)) return false;
        }
        return true;
      });
    const statusRank: Record<SituacaoEndereco, number> = { cep_invalido: 0, sem_cep: 1, incompleto: 2, completo: 3 };
    lista.sort((a, b) => {
      switch (ordenacao) {
        case "cep": return normalizarCEP(a.p.cep).localeCompare(normalizarCEP(b.p.cep));
        case "bairro": return (a.p.bairro ?? "").localeCompare(b.p.bairro ?? "");
        case "situacao": return statusRank[a.aval.status] - statusRank[b.aval.status];
        case "incompletos_primeiro": {
          const d = (a.aval.completo ? 1 : 0) - (b.aval.completo ? 1 : 0);
          return d !== 0 ? d : (a.p.nome ?? "").localeCompare(b.p.nome ?? "", "pt-BR");
        }
        default: return (a.p.nome ?? "").localeCompare(b.p.nome ?? "", "pt-BR");
      }
    });
    return lista;
  }, [pacientes, termo, filtroSituacao, ordenacao]);

  const filtroAtivo = termo.trim().length > 0 || filtroSituacao !== "todos";

  return (
    <>
      <PageHeader
        title="Base de Pacientes"
        description={`Total de pacientes cadastrados: ${totalCadastrados.toLocaleString("pt-BR")}${
          filtroAtivo ? ` · Exibidos: ${listaFiltrada.length.toLocaleString("pt-BR")} de ${totalCadastrados.toLocaleString("pt-BR")} pacientes` : ""
        }${isFetching ? " · buscando…" : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setEditing({ ...vazio })} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <Plus className="h-4 w-4" /> Novo Paciente
            </button>
            <button
              onClick={exportarTodos}
              disabled={exportando}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border-2 border-success text-success text-sm font-semibold hover:bg-success/10 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              {exportando
                ? progressoExport
                  ? `${progressoExport.carregados.toLocaleString("pt-BR")} / ${progressoExport.total.toLocaleString("pt-BR")}…`
                  : "Preparando exportação…"
                : "Exportar todos os pacientes"}
            </button>
            <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90">
              <Upload className="h-4 w-4" /> Importar Planilha
            </button>
            <button onClick={() => setImportSusOpen(true)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border-2 border-primary text-primary text-sm font-semibold hover:bg-primary/10">
              <Users className="h-4 w-4" /> Importar SUS × CPF
            </button>
            <button onClick={baixarModeloPlanilhaPacientes} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <FileSpreadsheet className="h-4 w-4" /> Modelo
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onArquivo} />
          </div>
        }
      />

      <div className="p-8 space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {(() => {
            const total = pacientes.length;
            const avals = pacientes.map((p) => avaliarCompletudeEndereco(p));
            const completos = avals.filter((a) => a.status === "completo").length;
            const incompletos = avals.filter((a) => a.status === "incompleto").length;
            const semCep = avals.filter((a) => a.status === "sem_cep").length;
            const cepInvalido = avals.filter((a) => a.status === "cep_invalido").length;
            const cards = [
              {
                label: filtroAtivo
                  ? `Total de pacientes cadastrados · Exibidos: ${listaFiltrada.length.toLocaleString("pt-BR")} de ${totalCadastrados.toLocaleString("pt-BR")}`
                  : "Total de pacientes cadastrados",
                val: totalCadastrados.toLocaleString("pt-BR"),
                cls: "border-primary/40 bg-primary/5",
              },
              { label: "Endereços completos", val: completos, cls: "border-success/40 bg-success/5 text-success" },
              { label: "Endereços incompletos", val: incompletos, cls: "border-warning/40 bg-warning/5" },
              { label: "Sem CEP", val: semCep, cls: "border-muted" },
              { label: "CEP inválido", val: cepInvalido, cls: `border-destructive/40 bg-destructive/5 text-destructive${total ? "" : ""}` },
            ];
            return cards.map((c) => (
              <div key={c.label} className={`rounded-xl border p-3 ${c.cls}`}>
                <div className="text-2xl font-semibold">{c.val}</div>
                <div className="text-xs text-muted-foreground">{c.label}</div>
              </div>
            ));
          })()}
        </div>

        <div className="rounded-xl border bg-card p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-64">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Buscar por nome, CPF, Cartão SUS ou CEP…"
              className="flex-1 h-10 bg-transparent outline-none text-sm"
            />
          </div>
          <label className="text-xs flex items-center gap-2">
            Situação:
            <select value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value as typeof filtroSituacao)} className="h-9 rounded border bg-card px-2 text-sm">
              <option value="todos">Todos</option>
              <option value="completo">Endereço completo</option>
              <option value="incompleto_qualquer">Endereço incompleto</option>
              <option value="sem_cep">Sem CEP</option>
              <option value="cep_invalido">CEP inválido/incompleto</option>
              <option value="sem_logradouro">Sem logradouro</option>
              <option value="sem_numero">Sem número</option>
              <option value="sem_bairro">Sem bairro</option>
            </select>
          </label>
          <label className="text-xs flex items-center gap-2">
            Ordenar:
            <select value={ordenacao} onChange={(e) => setOrdenacao(e.target.value as typeof ordenacao)} className="h-9 rounded border bg-card px-2 text-sm">
              <option value="nome">Nome</option>
              <option value="cep">CEP</option>
              <option value="situacao">Situação</option>
              <option value="bairro">Bairro</option>
              <option value="incompletos_primeiro">Incompletos primeiro</option>
            </select>
          </label>
        </div>

        {relatorio && (
          <div className="rounded-xl border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Relatório da última importação</h3>
              <button onClick={() => setRelatorio(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span><strong className="text-success">{relatorio.criados}</strong> criados</span>
              <span><strong className="text-info">{relatorio.atualizados}</strong> atualizados (campos vazios preenchidos)</span>
              <span><strong>{relatorio.preservados}</strong> preservados (já existiam)</span>
              <span><strong>{relatorio.duplicidades_arquivo}</strong> duplicidades no arquivo</span>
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

        {(() => {
          const cepBusca = normalizarCEP(termo);
          const termoLower = termo.trim().toLowerCase();
          const lista = pacientes
            .map((p) => ({ p, aval: avaliarCompletudeEndereco(p) }))
            .filter(({ p, aval }) => {
              if (filtroSituacao === "completo" && aval.status !== "completo") return false;
              if (filtroSituacao === "sem_cep" && aval.status !== "sem_cep") return false;
              if (filtroSituacao === "cep_invalido" && aval.status !== "cep_invalido") return false;
              if (filtroSituacao === "incompleto_qualquer" && aval.completo) return false;
              if (filtroSituacao === "sem_logradouro" && (p.logradouro ?? "").trim()) return false;
              if (filtroSituacao === "sem_numero" && numeroInformado(p.numero)) return false;
              if (filtroSituacao === "sem_bairro" && (p.bairro ?? "").trim()) return false;
              if (cepBusca.length >= 3 && !normalizarCEP(p.cep).includes(cepBusca)) {
                // ainda considerar match por nome/cpf/cns via server (já filtrou)
                if (!(p.nome ?? "").toLowerCase().includes(termoLower)) return false;
              }
              return true;
            });
          const statusRank: Record<SituacaoEndereco, number> = { cep_invalido: 0, sem_cep: 1, incompleto: 2, completo: 3 };
          lista.sort((a, b) => {
            switch (ordenacao) {
              case "cep": return normalizarCEP(a.p.cep).localeCompare(normalizarCEP(b.p.cep));
              case "bairro": return (a.p.bairro ?? "").localeCompare(b.p.bairro ?? "");
              case "situacao": return statusRank[a.aval.status] - statusRank[b.aval.status];
              case "incompletos_primeiro": {
                const d = (a.aval.completo ? 1 : 0) - (b.aval.completo ? 1 : 0);
                return d !== 0 ? d : (a.p.nome ?? "").localeCompare(b.p.nome ?? "");
              }
              default: return (a.p.nome ?? "").localeCompare(b.p.nome ?? "");
            }
          });
          return (
            <div className="rounded-xl border bg-card overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left px-3 py-2">Nome</th>
                    <th className="text-left px-3 py-2">CPF</th>
                    <th className="text-left px-3 py-2">Telefone</th>
                    <th className="text-left px-3 py-2">Bairro</th>
                    <th className="text-left px-3 py-2">CEP</th>
                    <th className="text-left px-3 py-2">Situação do endereço</th>
                    <th className="text-left px-3 py-2">Comorbidades</th>
                    <th className="text-right px-3 py-2">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map(({ p, aval }) => {
                    const cepFmt = formatarCEP(p.cep);
                    let cepLabel: React.ReactNode = <span className="text-muted-foreground">Não informado</span>;
                    if (aval.cepValido) cepLabel = <span className="font-mono text-xs">{cepFmt}</span>;
                    else if (aval.cepPreenchido) cepLabel = <span className="font-mono text-xs text-destructive">CEP incompleto</span>;
                    let badge: React.ReactNode;
                    if (aval.status === "completo") badge = <span className="text-xs rounded-full px-2 py-0.5 border border-success/40 bg-success/10 text-success">Completo</span>;
                    else if (aval.status === "sem_cep") badge = <span className="text-xs rounded-full px-2 py-0.5 border bg-muted text-muted-foreground">Sem CEP</span>;
                    else if (aval.status === "cep_invalido") badge = <span className="text-xs rounded-full px-2 py-0.5 border border-destructive/40 bg-destructive/10 text-destructive">CEP inválido</span>;
                    else badge = <span className="text-xs rounded-full px-2 py-0.5 border border-warning/40 bg-warning/10 text-warning-foreground">Incompleto</span>;
                    return (
                      <tr key={p.id} className="border-t hover:bg-muted/40">
                        <td className="px-3 py-2 font-medium">{p.nome}</td>
                        <td className="px-3 py-2 font-mono text-xs">{formatarCPF(p.cpf)}</td>
                        <td className="px-3 py-2">{p.telefone ?? "—"}</td>
                        <td className="px-3 py-2">{p.bairro ?? "—"}</td>
                        <td className="px-3 py-2">{cepLabel}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col gap-0.5">
                            {badge}
                            {!aval.completo && aval.camposFaltantes.length > 0 && (
                              <span className="text-[10px] text-muted-foreground">{aval.camposFaltantes.join(" · ")}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-xs">{p.comorbidades ? <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 text-warning-foreground border border-warning/30 px-2 py-0.5">⚠ {p.comorbidades.slice(0, 30)}{p.comorbidades.length > 30 ? "…" : ""}</span> : "—"}</td>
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
                    );
                  })}
                  {lista.length === 0 && (
                    <tr><td colSpan={8} className="px-3 py-12 text-center text-muted-foreground text-sm">Nenhum paciente encontrado.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>

      {editing && <PacienteFormModal value={editing} onClose={() => setEditing(null)} onSave={(v) => salvarMut.mutate(v)} saving={salvarMut.isPending} />}
      {historico && <HistoricoModal paciente={historico} onClose={() => setHistorico(null)} />}
      <ImportarSusCpfDialog open={importSusOpen} onOpenChange={setImportSusOpen} onImportado={() => qc.invalidateQueries({ queryKey: ["pacientes"] })} />
    </>
  );
}


function PacienteFormModal({ value, onClose, onSave, saving }: { value: PacienteInsert & { id?: string }; onClose: () => void; onSave: (v: PacienteInsert & { id?: string }) => void; saving: boolean }) {
  const [v, setV] = useState(value);
  const { buscarEndereco, loading: buscandoCep } = useEnderecoAutoFill();

  function up<K extends keyof PacienteInsert>(k: K, val: PacienteInsert[K]) {
    setV((s: any) => ({ ...s, [k]: val }));
  }

  useEffect(() => {
    const cep = normalizarCEP(v.cep);
    if (cep.length === 8) {
      const timer = setTimeout(async () => {
        const res = await buscarEndereco(cep);
        if (res) {
          setV(s => ({
            ...s,
            logradouro: res.logradouro || s.logradouro,
            bairro: res.bairro || s.bairro,
            cidade: res.cidade || s.cidade,
            estado: res.estado || s.estado,
          }));
          if (res.origem === "local") {
            toast.success("Endereço preenchido via base interna oficial.");
          }
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [v.cep]);
  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <h2 className="font-semibold">{value.id ? "Editar paciente" : "Novo paciente"}</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cepDigits = normalizarCEP(v.cep);
            if (cepDigits.length > 0 && cepDigits.length !== 8) {
              toast.error("Informe um CEP válido com 8 dígitos.");
              return;
            }
            onSave({ ...v, cep: cepDigits || null });
          }}
          className="p-6 grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          <Lbl label="Nome *" full><input required className="inp" value={v.nome ?? ""} onChange={(e) => up("nome", e.target.value)} /></Lbl>
          <Lbl label="CPF *"><input required className="inp" value={v.cpf ?? ""} onChange={(e) => up("cpf", e.target.value)} /></Lbl>
          <Lbl label="Cartão SUS"><input className="inp" value={v.cns ?? ""} onChange={(e) => up("cns", e.target.value)} /></Lbl>
          <Lbl label="Data de nascimento"><input type="date" className="inp" value={v.data_nascimento ?? ""} onChange={(e) => up("data_nascimento", e.target.value || null)} /></Lbl>
          <Lbl label="Telefone"><input className="inp" value={v.telefone ?? ""} onChange={(e) => up("telefone", e.target.value)} /></Lbl>
          <Lbl label="CEP"><input
            className="inp"
            placeholder="00000-000"
            inputMode="numeric"
            value={(() => { const d = normalizarCEP(v.cep); return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`; })()}
            onChange={(e) => up("cep", e.target.value.replace(/\D/g, "").slice(0, 8))}
          /></Lbl>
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
  const qc = useQueryClient();
  const { isAdmin, isLogistica } = useAuth();
  const podeVerNotas = isAdmin || isLogistica;
  type Aba = "agendamentos" | "comorbidades" | "observacoes" | "notas" | "faltas";
  const [aba, setAba] = useState<Aba>("agendamentos");
  const [novaDesc, setNovaDesc] = useState("");
  const [novaData, setNovaData] = useState<string>(new Date().toISOString().slice(0, 10));
  const [novaObs, setNovaObs] = useState("");

  const { data: agendamentos = [], isFetching: loadingAg } = useQuery({
    queryKey: ["historico-paciente", paciente.id],
    queryFn: () => historicoPaciente(paciente),
  });
  const { data: comorbidades = [], isFetching: loadingCo } = useQuery({
    queryKey: ["comorbidades", paciente.id],
    queryFn: () => listarComorbidades(paciente.id),
  });
  const { data: observacoes = [] } = useQuery({
    queryKey: ["observacoes-paciente", paciente.id],
    queryFn: () => listarObservacoesPaciente(paciente.id, true),
  });
  const { data: notasInternas = [] } = useQuery({
    queryKey: ["notas-internas-paciente", paciente.id],
    queryFn: () => listarNotasInternasPaciente(paciente.id, true),
    enabled: podeVerNotas,
  });

  const addMut = useMutation({
    mutationFn: () =>
      registrarComorbidade({
        paciente_id: paciente.id,
        descricao: novaDesc,
        data_inicio: novaData,
        observacao: novaObs || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["comorbidades", paciente.id] });
      setNovaDesc(""); setNovaObs(""); setNovaData(new Date().toISOString().slice(0, 10));
      toast.success("Comorbidade registrada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const encerrarMut = useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo?: string }) => encerrarComorbidade(id, motivo),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["comorbidades", paciente.id] });
      toast.success("Comorbidade encerrada — mantida no histórico.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reabrirMut = useMutation({
    mutationFn: reabrirComorbidade,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["comorbidades", paciente.id] });
      toast.success("Comorbidade reaberta.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const excluirMut = useMutation({
    mutationFn: excluirComorbidade,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["comorbidades", paciente.id] });
      toast.success("Registro excluído.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ativas = comorbidades.filter((c) => !c.data_fim);
  const encerradas = comorbidades.filter((c) => c.data_fim);

  const faltas = agendamentos.filter((a) => a.status === "Faltou");
  const semContato = agendamentos.filter((a) => a.status === "Sem contato");
  const cancelados = agendamentos.filter((a) => a.status === "Cancelado");
  const eventosContato = [...faltas, ...semContato, ...cancelados].sort((a, b) =>
    (b.data_viagem ?? "").localeCompare(a.data_viagem ?? "")
  );

  const totalAg = agendamentos.length;
  const totalRealizados = agendamentos.filter((a) => a.status === "Realizado" || a.status === "Confirmado").length;
  const pctComparecimento = totalAg > 0 ? Math.round((totalRealizados / totalAg) * 100) : 0;

  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b flex items-center justify-between gap-4">
          <div className="flex-1">
            <h2 className="font-semibold">Prontuário · {paciente.nome}</h2>
            <p className="text-xs text-muted-foreground">
              CPF {formatarCPF(paciente.cpf)} · {paciente.cidade ?? "—"}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <span><strong>{totalAg}</strong> agendamentos</span>
              <span className="text-destructive"><strong>{faltas.length}</strong> faltas</span>
              <span className="text-warning"><strong>{semContato.length}</strong> sem contato</span>
              <span className={pctComparecimento >= 80 ? "text-success" : pctComparecimento >= 50 ? "text-warning" : "text-destructive"}>
                Comparecimento: <strong>{pctComparecimento}%</strong>
              </span>
            </div>
          </div>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>


        <div className="px-6 pt-4 border-b flex gap-2 flex-wrap">
          <TabBtn ativo={aba === "agendamentos"} onClick={() => setAba("agendamentos")}>
            Agendamentos ({agendamentos.length})
          </TabBtn>
          <TabBtn ativo={aba === "comorbidades"} onClick={() => setAba("comorbidades")}>
            Comorbidades ({ativas.length}·{encerradas.length})
          </TabBtn>
          <TabBtn ativo={aba === "observacoes"} onClick={() => setAba("observacoes")}>
            Observações ({observacoes.filter((o) => o.ativo).length})
          </TabBtn>
          {podeVerNotas && (
            <TabBtn ativo={aba === "notas"} onClick={() => setAba("notas")}>
              <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Notas Internas ({notasInternas.filter((n) => n.ativo).length})</span>
            </TabBtn>
          )}
          <TabBtn ativo={aba === "faltas"} onClick={() => setAba("faltas")}>
            Faltas & Contatos ({faltas.length})
          </TabBtn>
        </div>

        {aba === "agendamentos" && (
          <div className="p-6">
            <p className="text-xs text-muted-foreground mb-2">{loadingAg ? "Buscando…" : ""}</p>
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr><th className="text-left py-1">Data</th><th className="text-left">Hora</th><th className="text-left">Procedimento</th><th className="text-left">Destino</th><th className="text-left">Status</th></tr>
              </thead>
              <tbody>
                {agendamentos.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="py-1.5">{fmtDataBR(r.data_viagem)}</td>
                    <td>{r.horario_procedimento.slice(0, 5)}</td>
                    <td>{r.procedimento}</td>
                    <td>{r.municipio_destino} · {r.unidade_destino}</td>
                    <td className="text-xs">{r.status}</td>
                  </tr>
                ))}
                {agendamentos.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">Sem agendamentos.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {aba === "observacoes" && (
          <ObservacoesTab pacienteId={paciente.id} observacoes={observacoes} />
        )}

        {aba === "notas" && podeVerNotas && (
          <NotasInternasTab pacienteId={paciente.id} notas={notasInternas} />
        )}

        {aba === "faltas" && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <ResumoCard label="Faltas" valor={faltas.length} cor="destructive" />
              <ResumoCard label="Sem contato" valor={semContato.length} cor="warning" />
              <ResumoCard label="Cancelados" valor={cancelados.length} cor="muted" />
            </div>
            {eventosContato.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">Nenhum registro de falta ou contato.</p>
            )}
            <ul className="space-y-2">
              {eventosContato.map((r) => {
                const acomps = getAcompanhantesPreenchidos(r);
                return (
                  <li key={r.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <strong>{fmtDataBR(r.data_viagem)}</strong> · {r.horario_procedimento?.slice(0, 5)}
                        <span className="ml-2 text-xs px-2 py-0.5 rounded bg-muted">{r.status}</span>
                      </div>
                      <span className="text-xs text-muted-foreground">{r.procedimento}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{r.municipio_destino} · {r.unidade_destino}</p>
                    {r.observacoes && <p className="text-xs mt-2 whitespace-pre-wrap">{r.observacoes}</p>}
                    {acomps.length > 0 && (
                      <p className="text-xs mt-1 text-muted-foreground">
                        Acompanhante: {acomps.map((a) => `${a.nome}${a.cpf ? ` (CPF ${a.cpf})` : ""}`).join("; ")}
                      </p>
                    )}
                    {r.atualizado_por && <p className="text-xs mt-1 text-muted-foreground">Registrado por: {r.atualizado_por}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}


        {aba === "comorbidades" && (
          <div className="p-6 space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!novaDesc.trim()) { toast.error("Informe a comorbidade."); return; }
                addMut.mutate();
              }}
              className="rounded-lg border bg-muted/30 p-4 grid grid-cols-1 md:grid-cols-[1fr_180px_auto] gap-3 items-end"
            >
              <label className="block">
                <span className="block text-xs font-medium text-muted-foreground mb-1">Comorbidade *</span>
                <input className="inp2" value={novaDesc} onChange={(e) => setNovaDesc(e.target.value)} placeholder="Ex: Hipertensão arterial" required />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-muted-foreground mb-1">Data de inclusão</span>
                <input type="date" className="inp2" value={novaData} onChange={(e) => setNovaData(e.target.value)} />
              </label>
              <button type="submit" disabled={addMut.isPending} className="inline-flex items-center gap-2 h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60">
                <Plus className="h-4 w-4" /> Registrar
              </button>
              <label className="block md:col-span-3">
                <span className="block text-xs font-medium text-muted-foreground mb-1">Observação</span>
                <input className="inp2" value={novaObs} onChange={(e) => setNovaObs(e.target.value)} placeholder="Detalhes clínicos, CID, medicação em uso, etc." />
              </label>
            </form>

            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Ativas</h3>
              {ativas.length === 0 && <p className="text-sm text-muted-foreground">Sem comorbidades ativas.</p>}
              <ul className="space-y-2">
                {ativas.map((c) => (
                  <ItemComorbidade
                    key={c.id} c={c} isAdmin={isAdmin}
                    onEncerrar={(motivo) => encerrarMut.mutate({ id: c.id, motivo })}
                    onExcluir={() => excluirMut.mutate(c.id)}
                  />
                ))}
              </ul>
            </section>

            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Histórico (encerradas)</h3>
              {loadingCo && <p className="text-xs text-muted-foreground">Carregando…</p>}
              {!loadingCo && encerradas.length === 0 && <p className="text-sm text-muted-foreground">Nenhum registro encerrado.</p>}
              <ul className="space-y-2">
                {encerradas.map((c) => (
                  <ItemComorbidade
                    key={c.id} c={c} isAdmin={isAdmin}
                    onReabrir={() => reabrirMut.mutate(c.id)}
                    onExcluir={() => excluirMut.mutate(c.id)}
                  />
                ))}
              </ul>
            </section>

            <style>{`.inp2 { width:100%; height:2.5rem; padding:0 .75rem; border:1px solid var(--color-border); border-radius:.5rem; background:var(--color-card); font-size:.875rem; }`}</style>
          </div>
        )}
      </div>
    </div>
  );
}

function TabBtn({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${ativo ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
    >{children}</button>
  );
}

function ItemComorbidade({
  c, isAdmin, onEncerrar, onReabrir, onExcluir,
}: {
  c: ComorbidadeRow;
  isAdmin: boolean;
  onEncerrar?: (motivo?: string) => void;
  onReabrir?: () => void;
  onExcluir: () => void;
}) {
  const ativo = !c.data_fim;
  return (
    <li className={`rounded-lg border p-3 ${ativo ? "bg-warning/5 border-warning/30" : "bg-muted/30"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm">{c.descricao}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Iniciada em {fmtDataBR(c.data_inicio)}
            {c.registrado_por_nome ? ` por ${c.registrado_por_nome}` : ""}
            {c.data_fim ? ` · Encerrada em ${fmtDataBR(c.data_fim)}${c.encerrado_por_nome ? ` por ${c.encerrado_por_nome}` : ""}` : ""}
          </p>
          {c.observacao && <p className="text-xs mt-1">{c.observacao}</p>}
          {c.motivo_encerramento && <p className="text-xs mt-1 italic text-muted-foreground">Motivo: {c.motivo_encerramento}</p>}
        </div>
        <div className="flex gap-1 shrink-0">
          {ativo && onEncerrar && (
            <button
              title="Encerrar (mantém no histórico)"
              onClick={() => {
                const motivo = prompt("Motivo do encerramento (opcional):") ?? undefined;
                onEncerrar(motivo || undefined);
              }}
              className="inline-flex items-center gap-1 h-8 px-2 rounded border text-xs hover:bg-muted"
            ><StopCircle className="h-3.5 w-3.5" /> Encerrar</button>
          )}
          {!ativo && onReabrir && (
            <button
              title="Reabrir"
              onClick={onReabrir}
              className="inline-flex items-center gap-1 h-8 px-2 rounded border text-xs hover:bg-muted"
            ><RotateCcw className="h-3.5 w-3.5" /> Reabrir</button>
          )}
          {isAdmin && (
            <button
              title="Excluir definitivamente"
              onClick={() => { if (confirm("Excluir este registro do histórico?")) onExcluir(); }}
              className="inline-flex items-center gap-1 h-8 px-2 rounded text-destructive hover:bg-destructive/10 text-xs"
            ><Trash2 className="h-3.5 w-3.5" /></button>
          )}
        </div>
      </div>
    </li>
  );
}

function ResumoCard({ label, valor, cor }: { label: string; valor: number; cor: "destructive" | "warning" | "muted" }) {
  const cls =
    cor === "destructive" ? "bg-destructive/10 text-destructive border-destructive/30"
    : cor === "warning" ? "bg-warning/10 text-warning-foreground border-warning/30"
    : "bg-muted/40 border-border";
  return (
    <div className={`rounded-lg border p-3 ${cls}`}>
      <p className="text-xs uppercase tracking-wide opacity-80">{label}</p>
      <p className="text-2xl font-bold">{valor}</p>
    </div>
  );
}

function ObservacoesTab({ pacienteId, observacoes }: { pacienteId: string; observacoes: ObservacaoPaciente[] }) {
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const [texto, setTexto] = useState("");
  const [tipo, setTipo] = useState("geral");
  const [visibilidade, setVisibilidade] = useState("equipe");

  const criarMut = useMutation({
    mutationFn: () => criarObservacaoPaciente(pacienteId, texto, tipo, visibilidade),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["observacoes-paciente", pacienteId] });
      setTexto("");
      toast.success("Observação registrada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const inativarMut = useMutation({
    mutationFn: inativarObservacaoPaciente,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["observacoes-paciente", pacienteId] });
      toast.success("Observação inativada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reativarMut = useMutation({
    mutationFn: (id: string) => atualizarObservacaoPaciente(id, { ativo: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["observacoes-paciente", pacienteId] });
      toast.success("Observação reativada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="p-6 space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!texto.trim()) { toast.error("Digite a observação."); return; }
          criarMut.mutate();
        }}
        className="rounded-lg border bg-muted/30 p-4 space-y-3"
      >
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Nova observação sobre o paciente…"
          className="w-full min-h-20 p-3 rounded border bg-card text-sm"
          required
        />
        <div className="flex gap-3 flex-wrap items-end">
          <label className="text-xs">
            <span className="block text-muted-foreground mb-1">Tipo</span>
            <select className="h-9 px-2 rounded border bg-card text-sm" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="geral">Geral</option>
              <option value="clinica">Clínica</option>
              <option value="logistica">Logística</option>
              <option value="social">Social</option>
            </select>
          </label>
          <label className="text-xs">
            <span className="block text-muted-foreground mb-1">Visibilidade</span>
            <select className="h-9 px-2 rounded border bg-card text-sm" value={visibilidade} onChange={(e) => setVisibilidade(e.target.value)}>
              <option value="equipe">Equipe</option>
              <option value="restrita">Restrita</option>
            </select>
          </label>
          <button type="submit" disabled={criarMut.isPending} className="ml-auto h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60">
            {criarMut.isPending ? "Salvando…" : "Adicionar"}
          </button>
        </div>
      </form>

      {observacoes.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">Sem observações.</p>}
      <ul className="space-y-2">
        {observacoes.map((o) => (
          <li key={o.id} className={`rounded-lg border p-3 ${o.ativo ? "bg-card" : "bg-muted/30 opacity-70"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {fmtDataHoraBR(o.created_at)} · <strong>{o.criado_por_nome ?? "Sistema"}</strong>
                  {o.tipo_observacao && <span className="ml-2 px-1.5 py-0.5 rounded bg-muted text-[10px] uppercase">{o.tipo_observacao}</span>}
                  {o.visibilidade && <span className="ml-1 px-1.5 py-0.5 rounded bg-muted text-[10px] uppercase">{o.visibilidade}</span>}
                  {!o.ativo && <span className="ml-2 text-destructive">(inativa)</span>}
                </p>
                <p className="text-sm mt-1 whitespace-pre-wrap">{o.observacao}</p>
              </div>
              <div className="flex gap-1 shrink-0">
                {o.ativo
                  ? <button title="Inativar" onClick={() => { if (confirm("Inativar esta observação?")) inativarMut.mutate(o.id); }} className="p-1.5 rounded hover:bg-destructive/10 text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                  : isAdmin && <button title="Reativar" onClick={() => reativarMut.mutate(o.id)} className="p-1.5 rounded hover:bg-muted"><RotateCcw className="h-3.5 w-3.5" /></button>
                }
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NotasInternasTab({ pacienteId, notas }: { pacienteId: string; notas: NotaInternaPaciente[] }) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");

  const criarMut = useMutation({
    mutationFn: () => criarNotaInternaPaciente(pacienteId, texto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notas-internas-paciente", pacienteId] });
      setTexto("");
      toast.success("Nota interna registrada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const inativarMut = useMutation({
    mutationFn: inativarNotaInternaPaciente,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notas-internas-paciente", pacienteId] });
      toast.success("Nota inativada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="p-6 space-y-4">
      <div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
        <Lock className="h-3.5 w-3.5 inline mr-1" />
        Visível apenas para Administrador e Logística. Nunca aparece em comprovantes ou PDFs.
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!texto.trim()) { toast.error("Digite a nota."); return; }
          criarMut.mutate();
        }}
        className="rounded-lg border bg-muted/30 p-4 space-y-3"
      >
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Nota interna da equipe…"
          className="w-full min-h-20 p-3 rounded border bg-card text-sm"
          required
        />
        <div className="flex justify-end">
          <button type="submit" disabled={criarMut.isPending} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60">
            {criarMut.isPending ? "Salvando…" : "Adicionar nota"}
          </button>
        </div>
      </form>

      {notas.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">Sem notas internas.</p>}
      <ul className="space-y-2">
        {notas.map((n) => (
          <li key={n.id} className={`rounded-lg border p-3 ${n.ativo ? "bg-card" : "bg-muted/30 opacity-70"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {fmtDataHoraBR(n.created_at)} · <strong>{n.criado_por_nome ?? "Sistema"}</strong>
                  {!n.ativo && <span className="ml-2 text-destructive">(inativa)</span>}
                </p>
                <p className="text-sm mt-1 whitespace-pre-wrap">{n.nota}</p>
              </div>
              {n.ativo && (
                <button title="Inativar" onClick={() => { if (confirm("Inativar esta nota?")) inativarMut.mutate(n.id); }} className="p-1.5 rounded hover:bg-destructive/10 text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
