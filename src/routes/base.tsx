import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  atualizarAgendamento, cancelarAgendamento, listarAgendamentos,
  STATUS_LIST, type Agendamento, type StatusAgendamento, getAcompanhantes,
} from "@/lib/agendamentos";
import { listarVeiculos, calcularOcupacao, lugaresDeAgendamento, detectarConflitoHorario } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { exportarExcel, gerarRelatorioPDF } from "@/lib/exporters";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { Download, Pencil, X, Save, Printer, Truck, FileDown, CalendarPlus, AlertTriangle, Info, Lock, Users } from "lucide-react";
import { UnidadeCombobox, MunicipioCombobox } from "@/components/UnidadeCombobox";
import { localizarViagemPorHorarioPaciente, viagensDoVeiculoNaData, type ViagemExistente } from "@/lib/viagens";
import { detectarProximidade, MOTIVO_LABEL, type AgendamentoProximo } from "@/lib/proximidade";
import { useAuth } from "@/lib/auth";
import { LoteTransporteDialog } from "@/components/LoteTransporteDialog";

function horaHHMM(valor: string | null | undefined): string {
  const match = String(valor ?? "").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return "";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

function textoBusca(valor: string | null | undefined): string {
  return (valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export const Route = createFileRoute("/base")({
  head: () => ({
    meta: [
      { title: "Base de Dados — Transporte de Pacientes" },
      { name: "description", content: "Tabela completa com todos os agendamentos registrados." },
    ],
  }),
  component: BaseDados,
});

function BaseDados() {
  const qc = useQueryClient();
  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const [data, setData] = useState("");
  const [paciente, setPaciente] = useState("");
  const [municipio, setMunicipio] = useState("");
  const [unidade, setUnidade] = useState("");
  const [procedimento, setProcedimento] = useState("");
  const [horarioFiltro, setHorarioFiltro] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState<"" | "intermunicipal" | "municipal" | "hemodialise">("");
  const [status, setStatus] = useState<StatusAgendamento | "">("");
  const [editing, setEditing] = useState<Agendamento | null>(null);
  const [transp, setTransp] = useState<Agendamento | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [loteOpen, setLoteOpen] = useState(false);

  function toggleSel(id: string) {
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }
  function limparSel() { setSelecionados(new Set()); }

  const filtered = useMemo(() => {
    const arr = rows.filter((r) =>
      (!data || r.data_viagem === data) &&
      (!paciente || r.nome_paciente.toLowerCase().includes(paciente.toLowerCase()) || r.cpf.includes(paciente)) &&
      (!municipio || r.municipio_destino.toLowerCase().includes(municipio.toLowerCase())) &&
      (!unidade || r.unidade_destino.toLowerCase().includes(unidade.toLowerCase())) &&
      (!procedimento || r.procedimento.toLowerCase().includes(procedimento.toLowerCase())) &&
      (!horarioFiltro || r.horario_procedimento.slice(0, 5) === horarioFiltro) &&
      (!tipoFiltro || (r as { tipo_transporte?: string }).tipo_transporte === tipoFiltro) &&
      (!status || r.status === status)
    );
    return [...arr].sort((a, b) =>
      (a.municipio_destino ?? "").localeCompare(b.municipio_destino ?? "", "pt-BR") ||
      (a.horario_procedimento ?? "").localeCompare(b.horario_procedimento ?? "") ||
      (a.unidade_destino ?? "").localeCompare(b.unidade_destino ?? "", "pt-BR") ||
      (a.nome_paciente ?? "").localeCompare(b.nome_paciente ?? "", "pt-BR")
    );
  }, [rows, data, paciente, municipio, unidade, procedimento, horarioFiltro, tipoFiltro, status]);

  async function onCancel(r: Agendamento) {
    if (!confirm(`Cancelar agendamento de ${r.nome_paciente}?`)) return;
    try {
      await cancelarAgendamento(r.id);
      qc.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success("Agendamento cancelado.");
    } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <>
      <PageHeader
        title="Base de Dados"
        description={`${filtered.length} de ${rows.length} agendamentos`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/novo" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <CalendarPlus className="h-4 w-4" /> Novo
            </Link>
            <button onClick={() => exportarExcel(filtered)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90">
              <Download className="h-4 w-4" /> Excel
            </button>
            <button
              onClick={() => gerarRelatorioPDF(filtered, data || new Date().toISOString().slice(0, 10))}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
            >
              <FileDown className="h-4 w-4" /> PDF
            </button>
          </div>
        }
      />
      <div className="p-8 space-y-5">
        <div className="rounded-xl border bg-card p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="filter" />
          <input placeholder="Paciente / CPF" value={paciente} onChange={(e) => setPaciente(e.target.value)} className="filter" />
          <input placeholder="Município" value={municipio} onChange={(e) => setMunicipio(e.target.value)} className="filter" />
          <input placeholder="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} className="filter" />
          <input placeholder="Procedimento" value={procedimento} onChange={(e) => setProcedimento(e.target.value)} className="filter" />
          <input type="time" placeholder="Horário" value={horarioFiltro} onChange={(e) => setHorarioFiltro(e.target.value)} className="filter" />
          <select value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value as never)} className="filter">
            <option value="">Todos os tipos</option>
            <option value="intermunicipal">Intermunicipal</option>
            <option value="municipal">Municipal</option>
            <option value="hemodialise">Hemodiálise</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value as never)} className="filter">
            <option value="">Todos os status</option>
            {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        {selecionados.size > 0 && (
          <div className="sticky top-2 z-20 rounded-xl border bg-primary/10 border-primary/30 backdrop-blur px-4 py-3 flex flex-wrap items-center gap-3 shadow-sm">
            <Users className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">
              {(() => {
                const sel = filtered.filter((r) => selecionados.has(r.id));
                const acomp = sel.reduce((s, p) => s + getAcompanhantes(p).length, 0);
                const ocup = sel.reduce((s, p) => s + lugaresDeAgendamento(p), 0);
                return `${sel.length} paciente(s) · ${acomp} acompanhante(s) · ocupação ${ocup}`;
              })()}
            </span>
            <div className="ml-auto flex gap-2">
              <button onClick={limparSel} className="h-8 px-3 rounded border text-xs">Limpar seleção</button>
              <button
                onClick={() => setLoteOpen(true)}
                className="h-8 px-3 rounded bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1"
              >
                <Truck className="h-3.5 w-3.5" /> Atribuir veículo em lote
              </button>
            </div>
          </div>
        )}

        <GruposLogistica rows={filtered} onDefinirTransporte={setTransp} selecionados={selecionados} onToggleSel={toggleSel} />


        <div className="rounded-xl border bg-card overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3">Data</th>
                  <th className="text-left px-4 py-3">Hora</th>
                  <th className="text-left px-4 py-3">Paciente</th>
                  <th className="text-left px-4 py-3">CPF / Idade</th>
                  <th className="text-left px-4 py-3">Município / Unidade</th>
                  <th className="text-left px-4 py-3">Acomp.</th>
                  <th className="text-left px-4 py-3">Transporte</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr><td colSpan={9} className="px-4 py-12 text-center text-muted-foreground">Nenhum agendamento encontrado.</td></tr>
                )}
                {filtered.map((r) => {
                  const acomp = getAcompanhantes(r);
                  const temTransp = !!(r.veiculo || r.veiculo_placa || r.motorista_nome);
                  return (
                    <tr key={r.id} className="border-t hover:bg-muted/30">
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">{formatBR(r.data_viagem)}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.horario_procedimento.slice(0, 5)}</td>
                      <td className="px-4 py-3 font-medium">{r.nome_paciente}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {r.cpf}<br/>{r.idade !== null ? `${r.idade} anos` : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>{r.municipio_destino}</div>
                        <div className="text-muted-foreground">{r.unidade_destino}</div>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">{acomp.length}</td>
                      <td className="px-4 py-3 text-xs">
                        {temTransp ? (
                          <span className="inline-flex items-center gap-1 text-success">
                            <Truck className="h-3.5 w-3.5" />{r.veiculo_placa || "✓"}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button onClick={() => window.open(`/voucher/${r.id}`, "_blank")} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded hover:bg-muted text-foreground" title="Voucher">
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => setTransp(r)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded hover:bg-info/10 text-info ml-1" title="Veículo / motorista">
                          <Truck className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => setEditing(r)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded hover:bg-primary-soft text-primary ml-1" title="Editar">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {r.status !== "Cancelado" && (
                          <button onClick={() => onCancel(r)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded hover:bg-destructive/10 text-destructive ml-1" title="Cancelar">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {editing && <EditDialog row={editing} onClose={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }} />}
      {transp && <TransporteDialog row={transp} onClose={() => { setTransp(null); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }} />}
      {loteOpen && (
        <LoteTransporteDialog
          pacientes={filtered.filter((r) => selecionados.has(r.id))}
          onClose={() => setLoteOpen(false)}
          onDone={() => { limparSel(); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }}
        />
      )}

      <style>{`
        .filter { height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.8125rem; background:var(--color-background); outline:none; }
        .filter:focus { border-color: var(--color-primary); box-shadow: 0 0 0 2px color-mix(in oklab, var(--color-primary) 15%, transparent); }
      `}</style>
    </>
  );
}

type GrupoUnidade = { unidade: string; pacientes: Agendamento[] };
type GrupoHorario = { horario: string; unidades: GrupoUnidade[]; total: number };
type GrupoMunicipio = { municipio: string; horarios: GrupoHorario[]; total: number };

function agruparPorMunicipioHorarioUnidade(rows: Agendamento[]): GrupoMunicipio[] {
  const mapMun = new Map<string, Map<string, Map<string, Agendamento[]>>>();
  for (const r of rows) {
    const mun = r.municipio_destino || "—";
    const hor = (r.horario_procedimento ?? "").slice(0, 5) || "—";
    const uni = r.unidade_destino || "—";
    if (!mapMun.has(mun)) mapMun.set(mun, new Map());
    const mH = mapMun.get(mun)!;
    if (!mH.has(hor)) mH.set(hor, new Map());
    const mU = mH.get(hor)!;
    if (!mU.has(uni)) mU.set(uni, []);
    mU.get(uni)!.push(r);
  }
  const munArr: GrupoMunicipio[] = [];
  for (const [municipio, mH] of mapMun) {
    const horarios: GrupoHorario[] = [];
    for (const [horario, mU] of mH) {
      const unidades: GrupoUnidade[] = [];
      for (const [unidade, pacientes] of mU) {
        unidades.push({ unidade, pacientes: pacientes.sort((a, b) => a.nome_paciente.localeCompare(b.nome_paciente, "pt-BR")) });
      }
      unidades.sort((a, b) => a.unidade.localeCompare(b.unidade, "pt-BR"));
      horarios.push({ horario, unidades, total: unidades.reduce((s, u) => s + u.pacientes.length, 0) });
    }
    horarios.sort((a, b) => a.horario.localeCompare(b.horario));
    munArr.push({ municipio, horarios, total: horarios.reduce((s, h) => s + h.total, 0) });
  }
  munArr.sort((a, b) => a.municipio.localeCompare(b.municipio, "pt-BR"));
  return munArr;
}

function GruposLogistica({ rows, onDefinirTransporte, selecionados, onToggleSel }: { rows: Agendamento[]; onDefinirTransporte: (r: Agendamento) => void; selecionados: Set<string>; onToggleSel: (id: string) => void }) {
  const grupos = useMemo(() => agruparPorMunicipioHorarioUnidade(rows), [rows]);
  if (grupos.length === 0) return null;
  const agora = new Date();
  return (
    <div className="rounded-xl border bg-card overflow-hidden shadow-sm">
      <div className="px-4 py-3 border-b bg-muted/30 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Logística por Município → Horário → Unidade ({rows.length} agendamento{rows.length === 1 ? "" : "s"})
      </div>
      <div className="divide-y">
        {grupos.map((mun) => {
          const comVeic = rows.filter((r) => r.municipio_destino === mun.municipio && (r.veiculo_id || r.veiculo_placa)).length;
          const aguardando = mun.total - comVeic;
          return (
            <div key={mun.municipio} className="p-4 space-y-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <span>📍 {mun.municipio}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {mun.total} paciente(s) · {comVeic} com veículo · {aguardando > 0 ? <span className="text-warning font-semibold">{aguardando} aguardando</span> : <span className="text-success">tudo alocado</span>}
                </span>
              </h3>
              {mun.horarios.map((h) => (
                <div key={h.horario} className="rounded-lg border bg-background/50">
                  <div className="px-3 py-2 border-b bg-muted/20 text-xs font-semibold flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-primary">🕒 {h.horario}</span>
                    <span className="text-muted-foreground font-normal">{h.total} paciente(s)</span>
                  </div>
                  <div className="divide-y">
                    {h.unidades.map((u) => {
                      const comV = u.pacientes.filter((p) => p.veiculo_id || p.veiculo_placa).length;
                      const sem = u.pacientes.length - comV;
                      const veicUsados = Array.from(new Set(u.pacientes.map((p) => p.veiculo_placa).filter(Boolean)));
                      return (
                        <div key={u.unidade} className="p-3 space-y-2">
                          <div className="text-xs font-semibold flex flex-wrap items-center gap-x-3 gap-y-1">
                            <label className="inline-flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={u.pacientes.filter((p) => p.status !== "Cancelado").every((p) => selecionados.has(p.id)) && u.pacientes.some((p) => p.status !== "Cancelado")}
                                onChange={(e) => {
                                  const marcar = e.target.checked;
                                  for (const p of u.pacientes) {
                                    if (p.status === "Cancelado") continue;
                                    if (marcar && !selecionados.has(p.id)) onToggleSel(p.id);
                                    if (!marcar && selecionados.has(p.id)) onToggleSel(p.id);
                                  }
                                }}
                              />
                              <span>🏥 {u.unidade}</span>
                            </label>
                            <span className="font-normal text-muted-foreground">
                              {u.pacientes.length} pac. · {comV} com veículo · {sem > 0 ? <span className="text-warning font-semibold">{sem} sem</span> : <span className="text-success">ok</span>}
                              {veicUsados.length > 0 && <> · Veículos: <span className="font-mono">{veicUsados.join(", ")}</span></>}
                            </span>
                          </div>
                          <ul className="space-y-1">
                            {u.pacientes.map((p) => {
                              const semVeic = !p.veiculo_id && !p.veiculo_placa;
                              const semMot = !p.motorista_id && !p.motorista_nome;
                              const acompCount = getAcompanhantes(p).length;
                              const dt = new Date(`${p.data_viagem}T${(p.horario_procedimento ?? "00:00").slice(0,5)}:00`);
                              const proximoMin = (dt.getTime() - agora.getTime()) / 60000;
                              const proximo = proximoMin >= 0 && proximoMin <= 120;
                              return (
                                <li key={p.id} className={`flex flex-wrap items-center gap-2 px-2 py-1.5 rounded text-xs ${semVeic ? "bg-warning/10" : "bg-muted/30"}`}>
                                  <input
                                    type="checkbox"
                                    checked={selecionados.has(p.id)}
                                    disabled={p.status === "Cancelado"}
                                    onChange={() => onToggleSel(p.id)}
                                  />
                                  <span className="font-medium flex-1 min-w-40">
                                    {p.nome_paciente}
                                    {acompCount > 0 && <span className="ml-1 text-muted-foreground">· +{acompCount} acomp.</span>}
                                  </span>
                                  <span className="text-muted-foreground font-mono">{p.cpf}</span>
                                  <StatusBadge status={p.status} />
                                  {semVeic && <span className="text-[10px] px-1.5 py-0.5 rounded bg-warning/20 text-warning font-semibold">SEM VEÍCULO</span>}
                                  {semMot && !semVeic && <span className="text-[10px] px-1.5 py-0.5 rounded bg-warning/20 text-warning font-semibold">SEM MOTORISTA</span>}
                                  {proximo && <span className="text-[10px] px-1.5 py-0.5 rounded bg-destructive/15 text-destructive font-semibold">HORÁRIO PRÓXIMO</span>}
                                  <button
                                    onClick={() => onDefinirTransporte(p)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90"
                                    title="Anexar veículo / motorista"
                                  >
                                    <Truck className="h-3 w-3" /> {semVeic ? "Definir transporte" : "Editar transporte"}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EditDialog({ row, onClose }: { row: Agendamento; onClose: () => void }) {
  const [form, setForm] = useState<Agendamento>(row);
  const [saving, setSaving] = useState(false);

  function set<K extends keyof Agendamento>(k: K, v: Agendamento[K]) {
    setForm((s) => ({ ...s, [k]: v }));
  }

  async function save() {
    setSaving(true);
    try {
      await atualizarAgendamento(row.id, form);
      toast.success("Agendamento atualizado.");
      onClose();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <Modal title="Editar agendamento" onClose={onClose}>
      <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        <Lbl label="Paciente"><input className="i" value={form.nome_paciente} onChange={(e) => set("nome_paciente", e.target.value)} /></Lbl>
        <Lbl label="Telefone"><input className="i" value={form.telefone} onChange={(e) => set("telefone", e.target.value)} /></Lbl>
        <Lbl label="CPF"><input className="i" value={form.cpf} onChange={(e) => set("cpf", e.target.value)} /></Lbl>
        <Lbl label="CNS"><input className="i" value={form.cns ?? ""} onChange={(e) => set("cns", e.target.value)} /></Lbl>
        <Lbl label="CEP"><input
          className="i"
          value={form.cep ?? ""}
          onChange={(e) => set("cep", e.target.value)}
          onBlur={async (e) => {
            const cep = e.target.value.replace(/\D/g, "");
            if (cep.length !== 8) return;
            try {
              const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
              const j = await r.json();
              if (j?.erro) return;
              setForm((s) => ({
                ...s,
                logradouro: j.logradouro || s.logradouro || "",
                bairro: j.bairro || s.bairro || "",
                cidade: j.localidade || s.cidade || "",
                estado: j.uf || s.estado || "",
                complemento: s.complemento || j.complemento || "",
              }));
            } catch { /* noop */ }
          }}
        /></Lbl>
        <Lbl label="Logradouro" full><input className="i" value={form.logradouro ?? ""} onChange={(e) => set("logradouro", e.target.value)} /></Lbl>
        <Lbl label="Número"><input className="i" value={form.numero ?? ""} onChange={(e) => set("numero", e.target.value)} /></Lbl>
        <Lbl label="Bairro"><input className="i" value={form.bairro ?? ""} onChange={(e) => set("bairro", e.target.value)} /></Lbl>
        <Lbl label="Cidade"><input className="i" value={form.cidade ?? ""} onChange={(e) => set("cidade", e.target.value)} /></Lbl>
        <Lbl label="Estado"><input className="i" value={form.estado ?? ""} onChange={(e) => set("estado", e.target.value)} /></Lbl>
        <Lbl label="Complemento" full><input className="i" value={form.complemento ?? ""} onChange={(e) => set("complemento", e.target.value)} /></Lbl>
        <Lbl label="Data nascimento"><input type="date" className="i" value={form.data_nascimento ?? ""} onChange={(e) => set("data_nascimento", e.target.value)} /></Lbl>
        <Lbl label="Data"><input type="date" className="i" value={form.data_viagem} onChange={(e) => set("data_viagem", e.target.value)} /></Lbl>
        <Lbl label="Horário"><input type="time" className="i" value={form.horario_procedimento.slice(0, 5)} onChange={(e) => set("horario_procedimento", e.target.value)} /></Lbl>
        <Lbl label="Município">
          <MunicipioCombobox value={form.municipio_destino} onChange={(m) => set("municipio_destino", m)} />
        </Lbl>
        <Lbl label="Unidade">
          <UnidadeCombobox
            value={form.unidade_destino}
            municipio={form.municipio_destino}
            onChange={(nome, u) => setForm((s) => ({ ...s, unidade_destino: nome, municipio_destino: u?.municipio ?? s.municipio_destino }))}
          />
        </Lbl>
        <Lbl label="Procedimento"><input className="i" value={form.procedimento} onChange={(e) => set("procedimento", e.target.value)} /></Lbl>
        <Lbl label="Status">
          <select className="i" value={form.status} onChange={(e) => set("status", e.target.value as StatusAgendamento)}>
            {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Lbl>
        <Lbl label="Observações" full>
          <textarea className="i min-h-20" value={form.observacoes ?? ""} onChange={(e) => set("observacoes", e.target.value)} />
        </Lbl>
      </div>
      <DialogFooter saving={saving} onSave={save} onClose={onClose} />
    </Modal>
  );
}

function TransporteDialog({ row, onClose }: { row: Agendamento; onClose: () => void }) {
  const { isAdmin, isLogistica } = useAuth();
  const podeForcar = isAdmin || isLogistica;
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const [veiculoId, setVeiculoId] = useState<string>(row.veiculo_id ?? "");
  const [motoristaId, setMotoristaId] = useState<string>(row.motorista_id ?? "");
  const [buscaMot, setBuscaMot] = useState("");
  const [horarioSaida, setHorarioSaida] = useState<string>(row.horario_saida?.slice(0, 5) ?? "");
  const [horarioRetorno, setHorarioRetorno] = useState<string>(row.horario_retorno_previsto?.slice(0, 5) ?? "");
  const [localSaida, setLocalSaida] = useState<string>(row.local_saida ?? "");
  const [municipioDestino, setMunicipioDestino] = useState<string>(row.municipio_destino ?? "");
  const [obs, setObs] = useState(row.observacao_viagem ?? "");
  const [acomp, setAcomp] = useState(() =>
    getAcompanhantes(row).map((a) => ({ nome: a.nome ?? "", cpf: a.cpf ?? "" }))
  );
  const [saving, setSaving] = useState(false);
  const [destravar, setDestravar] = useState(false);
  const [proximos, setProximos] = useState<AgendamentoProximo[]>([]);

  const veiculo = veiculos.find((v) => v.id === veiculoId) ?? null;
  const motorista = motoristas.find((m) => m.id === motoristaId) ?? null;
  const lugaresNecessarios = lugaresDeAgendamento(row);

  // Viagem já existente para este veículo + data cujo intervalo contém o horário do procedimento.
  // Não exige saída/retorno previamente digitados: esses campos são puxados da viagem encontrada.
  const viagemExistente: ViagemExistente | null = useMemo(
    () => (veiculoId
      ? localizarViagemPorHorarioPaciente(todos, veiculoId, row.data_viagem, row.horario_procedimento, {
        municipio_destino: municipioDestino || row.municipio_destino,
        unidade_destino: row.unidade_destino,
        veiculo,
        ignorarId: row.id,
        lugaresNecessarios,
      })
      : null),
    [veiculoId, todos, row.data_viagem, row.horario_procedimento, row.municipio_destino, row.unidade_destino, row.id, municipioDestino, veiculo, lugaresNecessarios],
  );

  // Outras viagens (períodos diferentes) do mesmo veículo no dia — informativo
  const outrasViagens = useMemo(
    () => (veiculoId ? viagensDoVeiculoNaData(todos, veiculoId, row.data_viagem, row.id) : []),
    [veiculoId, todos, row.data_viagem, row.id],
  );

  // Conflito de horário (sobreposição) com OUTRA viagem do mesmo veículo
  const conflitoHorario = useMemo(
    () => (veiculoId && horarioSaida && horarioRetorno
      ? detectarConflitoHorario(veiculoId, row.data_viagem, horarioSaida, horarioRetorno, row.id, todos)
      : null),
    [veiculoId, row.data_viagem, horarioSaida, horarioRetorno, row.id, todos],
  );

  const bloqueado = !!viagemExistente && !destravar;

  // Ao escolher um veículo com viagem compatível ao horário do procedimento, reaproveitar campos.
  useEffect(() => {
    if (!viagemExistente) return;
    setDestravar(false);
    const motoristaLocalizado = viagemExistente.motorista_id
      ? null
      : motoristas.find((m) => textoBusca(m.nome) === textoBusca(viagemExistente.motorista_nome));
    if (viagemExistente.motorista_id) setMotoristaId(viagemExistente.motorista_id);
    else if (motoristaLocalizado) setMotoristaId(motoristaLocalizado.id);
    else setMotoristaId("");
    if (viagemExistente.horario_saida) setHorarioSaida(viagemExistente.horario_saida);
    if (viagemExistente.horario_retorno_previsto) setHorarioRetorno(viagemExistente.horario_retorno_previsto);
    if (viagemExistente.local_saida) setLocalSaida(viagemExistente.local_saida);
    if (viagemExistente.municipio_destino) setMunicipioDestino(viagemExistente.municipio_destino);
    if (viagemExistente.observacao_viagem) setObs(viagemExistente.observacao_viagem);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viagemExistente?.motorista_id, viagemExistente?.motorista_nome, viagemExistente?.horario_saida, viagemExistente?.horario_retorno_previsto, viagemExistente?.local_saida, viagemExistente?.municipio_destino, viagemExistente?.observacao_viagem, motoristas]);

  // Proximidade por CEP/unidade/bairro/município para a data
  useEffect(() => {
    let cancel = false;
    detectarProximidade({
      data_viagem: row.data_viagem,
      unidade_destino: row.unidade_destino,
      municipio_destino: municipioDestino || row.municipio_destino,
      bairro_destino: row.bairro,
      cep_destino: row.cep,
      horario_procedimento: row.horario_procedimento,
      ignorarId: row.id,
    }).then((p) => { if (!cancel) setProximos(p); }).catch(() => {});
    return () => { cancel = true; };
  }, [row.id, row.data_viagem, row.unidade_destino, row.cep, row.bairro, row.horario_procedimento, municipioDestino, row.municipio_destino]);

  const motoristasFiltrados = useMemo(() => {
    const q = buscaMot.trim().toLowerCase();
    const ativos = motoristas.filter((m) => m.ativo || m.id === motoristaId);
    if (!q) return ativos;
    return ativos.filter((m) => m.nome.toLowerCase().includes(q) || (m.cpf ?? "").includes(q.replace(/\D/g, "")));
  }, [motoristas, buscaMot, motoristaId]);

  const ocupacao = useMemo(() => {
    if (!veiculo || !horarioSaida || !horarioRetorno) return null;
    // Ocupação calculada POR VIAGEM (mesmo período saída/retorno), não pelo dia inteiro.
    const lista = todos.filter((a) =>
      a.veiculo_id === veiculo.id &&
      a.data_viagem === row.data_viagem &&
      a.id !== row.id &&
      horaHHMM(a.horario_saida) === horaHHMM(horarioSaida) &&
      horaHHMM(a.horario_retorno_previsto) === horaHHMM(horarioRetorno),
    );
    return calcularOcupacao(veiculo, lista);
  }, [veiculo, todos, row.data_viagem, row.id, horarioSaida, horarioRetorno]);

  const excede = !!ocupacao && (ocupacao.ocupados + lugaresNecessarios) > ocupacao.capacidade;

  // Divergências apenas quando o período coincide (mesma viagem existente)
  const divergencias = useMemo(() => {
    if (!viagemExistente) return [] as string[];
    const d: string[] = [];
    if (viagemExistente.motorista_id && motoristaId && viagemExistente.motorista_id !== motoristaId) d.push("motorista");
    if (viagemExistente.municipio_destino && municipioDestino && viagemExistente.municipio_destino.trim().toLowerCase() !== municipioDestino.trim().toLowerCase()) d.push("município");
    return d;
  }, [viagemExistente, motoristaId, municipioDestino]);


  async function save() {
    if (veiculoId && excede) {
      toast.error("VEÍCULO LOTADO — selecione outro veículo.");
      return;
    }
    // BLOQUEIO DE SOBREPOSIÇÃO: mesmo veículo + mesma data + horários que se sobrepõem
    // a OUTRA viagem (período diferente). Apenas admin/logística podem sobrescrever.
    if (conflitoHorario) {
      const cs = conflitoHorario.horario_saida?.slice(0, 5) ?? "?";
      const cr = conflitoHorario.horario_retorno_previsto?.slice(0, 5) ?? "?";
      if (!podeForcar) {
        toast.error(
          `Este veículo já possui viagem cadastrada neste período (${cs}–${cr}). ` +
          `Escolha outro horário, outro veículo ou ajuste a viagem existente.`,
        );
        return;
      }
      if (!window.confirm(
        `Sobreposição detectada com viagem ${cs}–${cr}. Deseja continuar mesmo assim?`,
      )) return;
    }
    if (viagemExistente && divergencias.length > 0) {
      if (!podeForcar) {
        toast.error(`Este veículo já está vinculado a uma viagem nesta data com outro ${divergencias.join(", ")}. Use a viagem existente ou peça à logística para criar nova viagem em outro horário.`);
        return;
      }
      const justificativa = window.prompt(
        `Os campos divergem da viagem existente (${divergencias.join(", ")}). Informe a justificativa para sobrescrever:`,
        "",
      );
      if (!justificativa || !justificativa.trim()) {
        toast.error("Justificativa obrigatória para alterar dados da viagem.");
        return;
      }
      const carimbo = `[OVERRIDE LOGÍSTICA] ${new Date().toLocaleString("pt-BR")}: ${justificativa.trim()}`;
      setObs((o) => (o ? `${o}\n${carimbo}` : carimbo));
    }


    setSaving(true);
    try {
      const motoristaNomeEfetivo = motorista?.nome ?? viagemExistente?.motorista_nome ?? (motoristaId ? null : row.motorista_nome ?? null);
      const motoristaTelefoneEfetivo = motorista?.telefone ?? viagemExistente?.motorista_telefone ?? (motoristaId ? null : row.motorista_telefone ?? null);
      await atualizarAgendamento(row.id, {
        veiculo_id: veiculoId || null,
        veiculo: veiculo?.nome ?? null,
        veiculo_placa: veiculo?.placa ?? null,
        motorista_id: motoristaId || null,
        motorista_nome: motoristaNomeEfetivo,
        motorista_telefone: motoristaTelefoneEfetivo,
        horario_saida: horarioSaida || null,
        horario_retorno_previsto: horarioRetorno || null,
        local_saida: localSaida || null,
        municipio_destino: municipioDestino || row.municipio_destino,
        observacao_viagem: obs || null,
        acompanhantes: acomp as never,
        nome_acompanhante: acomp.find((a) => a.nome.trim())?.nome || null,
        necessita_acompanhante: acomp.length > 0,
      });
      toast.success("Logística atualizada (veículo + motorista).");
      onClose();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <Modal title="Logística — veículo, motorista e horários" onClose={onClose}>
      <div className="p-6 space-y-4 text-sm">
        <p className="text-xs text-muted-foreground">
          Paciente: <strong>{row.nome_paciente}</strong> · {formatBR(row.data_viagem)} · Procedimento {row.horario_procedimento.slice(0, 5)} · {row.municipio_destino} · Ocupa <strong>{lugaresNecessarios} lugar(es)</strong>
        </p>

        {viagemExistente && (
          <div className="rounded-lg border border-info/40 bg-info/5 p-3 space-y-2">
            <p className="text-xs flex items-start gap-2">
              <Info className="h-4 w-4 text-info shrink-0 mt-0.5" />
              <span>
                <strong>Viagem existente encontrada.</strong> Motorista, horários e destino foram preenchidos automaticamente para {formatBR(row.data_viagem)}:
                {" "}motorista <strong>{viagemExistente.motorista_nome ?? "—"}</strong>,
                {" "}saída <strong>{viagemExistente.horario_saida ?? "—"}</strong>,
                {" "}retorno <strong>{viagemExistente.horario_retorno_previsto ?? "—"}</strong>,
                {" "}destino <strong>{viagemExistente.municipio_destino ?? "—"}</strong>
                {" "}({viagemExistente.total_pacientes} paciente(s) já vinculado(s)).
              </span>
            </p>
            {viagemExistente.conflito && (
              <p className="text-xs text-warning flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" /> Atenção: a viagem existente tem registros divergentes — revise antes de confirmar.
              </p>
            )}
            {podeForcar && (
              <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <input type="checkbox" checked={destravar} onChange={(e) => setDestravar(e.target.checked)} />
                <Lock className="h-3 w-3" /> Destravar campos (admin/logística) — exigirá justificativa para sobrescrever.
              </label>
            )}
          </div>
        )}

        {conflitoHorario && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
            <span>
              <strong>Sobreposição de horário neste veículo.</strong> Já existe viagem cadastrada de{" "}
              <strong>{conflitoHorario.horario_saida?.slice(0, 5)}</strong> às{" "}
              <strong>{conflitoHorario.horario_retorno_previsto?.slice(0, 5)}</strong>{" "}
              em {formatBR(row.data_viagem)}. Escolha outro horário, outro veículo ou ajuste a viagem existente.
            </span>
          </div>
        )}

        {outrasViagens.length > 0 && !viagemExistente && (
          <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
            <p className="font-semibold flex items-center gap-1.5"><Info className="h-3.5 w-3.5" /> Outras viagens deste veículo em {formatBR(row.data_viagem)}:</p>
            <ul className="list-disc pl-5">
              {outrasViagens.map((v, i) => (
                <li key={i}>
                  <strong>{v.horario_saida}</strong>–<strong>{v.horario_retorno_previsto}</strong>{" "}
                  · {v.pacientes.length} paciente(s)
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">Você pode criar uma nova viagem em horário diferente sem sobreposição.</p>
          </div>
        )}



        {proximos.length > 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
            <p className="font-semibold flex items-center gap-1.5 mb-1"><Info className="h-3.5 w-3.5" /> {proximos.length} paciente(s) com destino próximo nesta data — avalie incluir na mesma viagem:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {proximos.slice(0, 5).map((p, i) => (
                <li key={i}>
                  <strong>{p.agendamento.nome_paciente}</strong> · {p.agendamento.unidade_destino} ({p.agendamento.municipio_destino}) · {p.agendamento.horario_procedimento.slice(0, 5)} — <em>{MOTIVO_LABEL[p.motivo]}</em>
                  {p.agendamento.veiculo_placa ? <> · veículo <strong>{p.agendamento.veiculo_placa}</strong></> : null}
                </li>
              ))}
              {proximos.length > 5 && <li>+{proximos.length - 5} outros…</li>}
            </ul>
          </div>
        )}

        <Lbl label="Veículo cadastrado">
          <select className="i" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
            <option value="">— Sem veículo —</option>
            {veiculos.filter((v) => v.ativo || v.id === veiculoId).map((v) => (
              <option key={v.id} value={v.id}>{v.nome} · {v.placa} · {v.capacidade} lugares {v.ativo ? "" : "(inativo)"}</option>
            ))}
          </select>
          {veiculos.length === 0 && (
            <p className="text-[11px] text-warning mt-1">Nenhum veículo cadastrado. Cadastre em <strong>Veículos</strong>.</p>
          )}
          {veiculo && (
            <p className="text-[11px] text-muted-foreground mt-1">
              Veículo: <strong>{veiculo.nome}</strong> · {veiculo.placa} · {veiculo.capacidade} lugares
            </p>
          )}
        </Lbl>

        <fieldset disabled={bloqueado} className={bloqueado ? "opacity-70" : ""}>
          <Lbl label="Motorista (cadastrado)">
            <input
              placeholder="Buscar motorista por nome ou CPF…"
              value={buscaMot}
              onChange={(e) => setBuscaMot(e.target.value)}
              className="i mb-2"
            />
            <select className="i" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
              <option value="">— Sem motorista —</option>
              {motoristasFiltrados.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}{m.cpf ? ` · CPF ${m.cpf}` : ""}{m.ativo ? "" : " (inativo)"}
                </option>
              ))}
            </select>
            {motoristas.length === 0 && (
              <p className="text-[11px] text-warning mt-1">Nenhum motorista cadastrado. Cadastre em <strong>Motoristas</strong>.</p>
            )}
            {motorista && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Telefone: <strong>{motorista.telefone ?? "—"}</strong>{motorista.cnh ? ` · CNH: ${motorista.cnh}` : ""}
              </p>
            )}
            {!motoristaId && row.motorista_nome && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Motorista anterior (registro antigo): <strong>{row.motorista_nome}</strong>
              </p>
            )}
          </Lbl>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Lbl label="Horário de saída do veículo">
              <input type="time" className="i" value={horarioSaida} onChange={(e) => setHorarioSaida(e.target.value)} />
            </Lbl>
            <Lbl label="Horário de retorno previsto">
              <input type="time" className="i" value={horarioRetorno} onChange={(e) => setHorarioRetorno(e.target.value)} />
            </Lbl>
          </div>
          <Lbl label="Município de destino da viagem">
            <MunicipioCombobox value={municipioDestino} onChange={setMunicipioDestino} />
          </Lbl>
          <Lbl label="Local de saída do transporte">
            <input className="i" value={localSaida} onChange={(e) => setLocalSaida(e.target.value)} placeholder="Ex.: Garagem da Secretaria de Saúde" />
          </Lbl>
        </fieldset>

        {ocupacao && veiculo && (
          <OcupacaoCard ocupacao={ocupacao} lugaresNecessarios={lugaresNecessarios} excede={excede} />
        )}


        <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Acompanhantes informados pela Marcação</span>
            <span className="font-mono">{acomp.length} {acomp.length === 1 ? "acompanhante" : "acompanhantes"}</span>
          </div>
          {acomp.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem acompanhantes para este paciente.</p>
          ) : (
            acomp.map((a, i) => (
              <div key={i} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Acompanhante {i + 1} — Nome</label>
                  <input className="i" value={a.nome} onChange={(e) => setAcomp((s) => s.map((x, idx) => idx === i ? { ...x, nome: e.target.value } : x))} placeholder="Nome completo" />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Acompanhante {i + 1} — CPF</label>
                  <input className="i" value={a.cpf} onChange={(e) => setAcomp((s) => s.map((x, idx) => idx === i ? { ...x, cpf: e.target.value } : x))} placeholder="000.000.000-00" />
                </div>
              </div>
            ))
          )}
        </div>
        <Lbl label="Observação da viagem">
          <textarea className="i min-h-20" value={obs} onChange={(e) => setObs(e.target.value)} />
        </Lbl>
      </div>
      <DialogFooter saving={saving} onSave={save} onClose={onClose} />
    </Modal>
  );
}


function OcupacaoCard({ ocupacao, lugaresNecessarios, excede }: { ocupacao: ReturnType<typeof calcularOcupacao>; lugaresNecessarios: number; excede: boolean }) {
  const pct = Math.min(100, (ocupacao.ocupados / ocupacao.capacidade) * 100);
  return (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span>Ocupação atual do veículo na data</span>
        <span className="font-mono font-semibold">{ocupacao.ocupados}/{ocupacao.capacidade} · {ocupacao.restantes} vagas</span>
      </div>
      <div className="h-2 rounded-full bg-background overflow-hidden">
        <div className={`h-full ${ocupacao.alerta === "LOTADO" ? "bg-destructive" : ocupacao.alerta === "POUCAS_VAGAS" ? "bg-warning" : "bg-success"}`} style={{ width: `${pct}%` }} />
      </div>
      {excede ? (
        <p className="text-xs font-bold text-destructive">🚫 VEÍCULO LOTADO — este paciente ocupa {lugaresNecessarios} lugar(es) e não cabem mais.</p>
      ) : ocupacao.alerta === "POUCAS_VAGAS" ? (
        <p className="text-xs font-bold text-warning">⚠ ATENÇÃO: poucas vagas disponíveis</p>
      ) : (
        <p className="text-xs text-success">✓ Há vagas suficientes ({ocupacao.restantes} disponíveis · este paciente ocupa {lugaresNecessarios}).</p>
      )}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>
        {children}
        <style>{`
          .i { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.875rem; background:var(--color-background); outline:none; }
          textarea.i { padding:0.5rem 0.625rem; height:auto; }
          .i:focus { border-color: var(--color-primary); }
        `}</style>
      </div>
    </div>
  );
}

function DialogFooter({ saving, onSave, onClose }: { saving: boolean; onSave: () => void; onClose: () => void }) {
  return (
    <footer className="px-6 py-4 border-t flex justify-end gap-2">
      <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
      <button onClick={onSave} disabled={saving} className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2">
        <Save className="h-4 w-4" />{saving ? "Salvando…" : "Salvar"}
      </button>
    </footer>
  );
}

function Lbl({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <label className={`block ${full ? "md:col-span-2" : ""}`}>
      <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}

function formatBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
