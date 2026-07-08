import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Calendar, Filter, Truck, User, RefreshCw, X, CheckCircle2, PhoneOff, UserX,
  ArrowRight, ArrowLeft,
} from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  listarAgendamentosPorTipo, atualizarAgendamento, cancelarAgendamento,
  getAcompanhantesPreenchidos, STATUS_LIST,
  type Agendamento, type StatusAgendamento,
} from "@/lib/agendamentos";
import { listarVeiculos } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import {
  listarTrechosPorAgendamento,
  montarTrechosComFallback,
  type TrechoView,
} from "@/lib/hemodialiseTrechos";
import { TrechoIdaDialog } from "@/components/TrechoIdaDialog";
import { TrechoRetornoDialog } from "@/components/TrechoRetornoDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/hemodialise/transportes")({
  head: () => ({ meta: [{ title: "Agenda de Transportes — Hemodiálise" }] }),
  component: AgendaTransportesHemodialise,
});

type ModoView = "diario" | "semanal";

function hojeISO(): string {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}
function addDaysISO(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}
function startOfWeek(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay();
  const seg = (dow + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - seg);
  return dt.toISOString().slice(0, 10);
}
function fmtBR(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
const DIAS_LONGO = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function classificarPeriodo(hora: string | null): "Manhã" | "Tarde" | "Noite" | "—" {
  if (!hora) return "—";
  const h = Number(hora.slice(0, 2));
  if (!Number.isFinite(h)) return "—";
  if (h < 12) return "Manhã";
  if (h < 18) return "Tarde";
  return "Noite";
}

function AgendaTransportesHemodialise() {
  const { isAprovado, isAdmin, isLogistica, isMarcacao } = useAuth();
  const pode = isAprovado && (isAdmin || isLogistica || isMarcacao);
  const qc = useQueryClient();

  const [modo, setModo] = useState<ModoView>("diario");
  const [dataRef, setDataRef] = useState<string>(hojeISO());
  const [fPeriodo, setFPeriodo] = useState<string>("todos");
  const [fMunicipio, setFMunicipio] = useState<string>("todos");
  const [fClinica, setFClinica] = useState<string>("todos");
  const [fVeiculo, setFVeiculo] = useState<string>("todos");
  const [fMotorista, setFMotorista] = useState<string>("todos");
  const [fPaciente, setFPaciente] = useState<string>("");
  const [fStatus, setFStatus] = useState<string>("todos");

  const { data: ags = [], isLoading } = useQuery({
    queryKey: ["agendamentos_hemodialise"],
    queryFn: () => listarAgendamentosPorTipo("hemodialise"),
    enabled: pode,
  });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos, enabled: pode });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas, enabled: pode });

  const veiMap = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);
  const motMap = useMemo(() => new Map(motoristas.map((m) => [m.id, m])), [motoristas]);

  const municipios = useMemo(
    () => [...new Set(ags.map((a) => a.municipio_destino).filter(Boolean))].sort(),
    [ags],
  );
  const clinicas = useMemo(
    () => [...new Set(ags.map((a) => a.unidade_destino).filter(Boolean))].sort(),
    [ags],
  );

  const semanaInicio = startOfWeek(dataRef);
  const semanaDias = Array.from({ length: 7 }, (_, i) => addDaysISO(semanaInicio, i));

  const filtrados = useMemo(() => {
    const nomeAlvo = fPaciente.trim().toLowerCase();
    return ags.filter((a) => {
      if (modo === "diario" && a.data_viagem !== dataRef) return false;
      if (modo === "semanal" && (a.data_viagem < semanaInicio || a.data_viagem > semanaDias[6])) return false;
      if (fPeriodo !== "todos" && classificarPeriodo(a.horario_saida) !== fPeriodo) return false;
      if (fMunicipio !== "todos" && a.municipio_destino !== fMunicipio) return false;
      if (fClinica !== "todos" && a.unidade_destino !== fClinica) return false;
      if (fVeiculo !== "todos" && a.veiculo_id !== fVeiculo) return false;
      if (fMotorista !== "todos" && a.motorista_id !== fMotorista) return false;
      if (fStatus !== "todos" && a.status !== fStatus) return false;
      if (nomeAlvo && !(a.nome_paciente ?? "").toLowerCase().includes(nomeAlvo)) return false;
      return true;
    });
  }, [ags, modo, dataRef, semanaInicio, semanaDias, fPeriodo, fMunicipio, fClinica, fVeiculo, fMotorista, fStatus, fPaciente]);

  // Carrega trechos apenas dos agendamentos visíveis no dia
  const idsVisiveis = useMemo(() => filtrados.map((a) => a.id), [filtrados]);
  const { data: trechosMap = {} } = useQuery({
    queryKey: ["hemo_trechos", idsVisiveis],
    queryFn: () => listarTrechosPorAgendamento(idsVisiveis),
    enabled: pode && idsVisiveis.length > 0,
  });

  const [editando, setEditando] = useState<Agendamento | null>(null);
  const [dialogIda, setDialogIda] = useState<{ a: Agendamento; trecho: TrechoView } | null>(null);
  const [dialogRetorno, setDialogRetorno] = useState<{ a: Agendamento; trecho: TrechoView } | null>(null);

  if (!pode) {
    return <div className="p-10 text-sm text-muted-foreground">Acesso restrito a Administrador, Logística e Marcação.</div>;
  }

  const invalidate = () => qc.invalidateQueries({ queryKey: ["agendamentos_hemodialise"] });
  const invalidateTrechos = () => qc.invalidateQueries({ queryKey: ["hemo_trechos"] });

  async function acaoStatus(a: Agendamento, novo: StatusAgendamento) {
    try {
      await atualizarAgendamento(a.id, { status: novo });
      toast.success(`Status atualizado para ${novo}.`);
      invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao atualizar status.");
    }
  }
  async function acaoCancelar(a: Agendamento) {
    if (!confirm(`Cancelar o transporte de ${a.nome_paciente} em ${fmtBR(a.data_viagem)}?\nA programação recorrente NÃO será alterada.`)) return;
    try {
      await cancelarAgendamento(a.id, "Cancelado na agenda de transportes de hemodiálise.");
      toast.success("Transporte cancelado.");
      invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao cancelar.");
    }
  }

  return (
    <>
      <PageHeader
        title="Agenda de Transportes — Hemodiálise"
        description="Operação diária do transporte sanitário. Ida e retorno organizados separadamente."
      />

      <div className="p-6 space-y-4 max-w-[1600px]">
        {/* Barra de modo */}
        <div className="flex flex-wrap items-center gap-2 border rounded-lg p-3 bg-card">
          <div className="inline-flex rounded-md border overflow-hidden">
            <button
              className={`px-3 py-1.5 text-xs ${modo === "diario" ? "bg-primary text-primary-foreground" : "bg-background"}`}
              onClick={() => setModo("diario")}
            >Diário</button>
            <button
              className={`px-3 py-1.5 text-xs ${modo === "semanal" ? "bg-primary text-primary-foreground" : "bg-background"}`}
              onClick={() => setModo("semanal")}
            >Semanal</button>
          </div>

          <div className="inline-flex items-center gap-1">
            <Button variant="outline" size="sm" onClick={() => setDataRef(addDaysISO(dataRef, modo === "semanal" ? -7 : -1))}>◀</Button>
            <div className="inline-flex items-center gap-1 border rounded px-2 py-1 bg-background">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="date"
                value={dataRef}
                onChange={(e) => setDataRef(e.target.value)}
                className="text-xs bg-transparent outline-none"
              />
            </div>
            <Button variant="outline" size="sm" onClick={() => setDataRef(addDaysISO(dataRef, modo === "semanal" ? 7 : 1))}>▶</Button>
            <Button variant="ghost" size="sm" onClick={() => setDataRef(hojeISO())}>Hoje</Button>
          </div>
        </div>

        {/* Filtros */}
        <div className="border rounded-lg p-3 bg-card">
          <div className="flex items-center gap-2 mb-2 text-xs font-medium text-muted-foreground">
            <Filter className="h-3.5 w-3.5" /> Filtros
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
            <Select value={fPeriodo} onValueChange={setFPeriodo}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Período" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Período: todos</SelectItem>
                <SelectItem value="Manhã">Manhã</SelectItem>
                <SelectItem value="Tarde">Tarde</SelectItem>
                <SelectItem value="Noite">Noite</SelectItem>
              </SelectContent>
            </Select>
            <Select value={fMunicipio} onValueChange={setFMunicipio}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Município: todos</SelectItem>
                {municipios.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fClinica} onValueChange={setFClinica}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Clínica: todas</SelectItem>
                {clinicas.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fVeiculo} onValueChange={setFVeiculo}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Veículo: todos</SelectItem>
                {veiculos.map((v) => <SelectItem key={v.id} value={v.id}>{v.nome} · {v.placa}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fMotorista} onValueChange={setFMotorista}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Motorista: todos</SelectItem>
                {motoristas.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fStatus} onValueChange={setFStatus}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Status: todos</SelectItem>
                {STATUS_LIST.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input
              placeholder="Paciente…"
              value={fPaciente}
              onChange={(e) => setFPaciente(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center text-sm text-muted-foreground">Carregando…</div>
        ) : modo === "semanal" ? (
          <VisaoSemanal dias={semanaDias} agendamentos={filtrados} onSelect={(iso) => { setDataRef(iso); setModo("diario"); }} />
        ) : (
          <ListaDiaria
            data={dataRef}
            agendamentos={filtrados}
            trechosMap={trechosMap}
            veiMap={veiMap}
            motMap={motMap}
            onEditar={setEditando}
            onStatus={acaoStatus}
            onCancelar={acaoCancelar}
            onDefinirIda={(a, trecho) => setDialogIda({ a, trecho })}
            onDefinirRetorno={(a, trecho) => setDialogRetorno({ a, trecho })}
          />
        )}
      </div>

      {editando && (
        <EditarTransporteDialog
          agendamento={editando}
          veiculos={veiculos}
          motoristas={motoristas}
          onClose={() => setEditando(null)}
          onSaved={() => { setEditando(null); invalidate(); }}
        />
      )}

      {dialogIda && (
        <TrechoIdaDialog
          open
          onOpenChange={(o) => { if (!o) setDialogIda(null); }}
          agendamento={dialogIda.a}
          trecho={dialogIda.trecho}
          veiculos={veiculos}
          motoristas={motoristas}
          onSaved={() => { invalidateTrechos(); }}
        />
      )}

      {dialogRetorno && (
        <TrechoRetornoDialog
          open
          onOpenChange={(o) => { if (!o) setDialogRetorno(null); }}
          agendamento={dialogRetorno.a}
          trecho={dialogRetorno.trecho}
          veiculos={veiculos}
          motoristas={motoristas}
          onSaved={() => { invalidateTrechos(); }}
        />
      )}
    </>
  );
}

/* ============================ Visão Semanal ============================ */

function VisaoSemanal({
  dias, agendamentos, onSelect,
}: {
  dias: string[];
  agendamentos: Agendamento[];
  onSelect: (iso: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
      {dias.map((iso) => {
        const dow = new Date(iso + "T00:00:00Z").getUTCDay();
        const doDia = agendamentos.filter((a) => a.data_viagem === iso);
        const ativos = doDia.filter((a) => a.status !== "Cancelado").length;
        return (
          <button
            key={iso}
            onClick={() => onSelect(iso)}
            className="border rounded-lg p-3 bg-card hover:border-primary text-left transition"
          >
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{DIAS_LONGO[dow]}</div>
            <div className="text-sm font-semibold">{fmtBR(iso)}</div>
            <div className="mt-2 text-2xl font-bold">{ativos}</div>
            <div className="text-[10px] text-muted-foreground">
              {doDia.length === 0 ? "sem transportes" : `${doDia.length} total · ${doDia.length - ativos} cancelados`}
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* ============================ Lista Diária ============================ */

type TrechosMap = Record<string, { ida: unknown; retorno: unknown }>;

type VeiculoMini = { id: string; nome: string; placa: string; capacidade: number };
type MotoristaMini = { id: string; nome: string; telefone: string | null };

function labelVeiculo(id: string | null | undefined, veiMap: Map<string, VeiculoMini>): string | null {
  if (!id) return null;
  const v = veiMap.get(id);
  return v ? `${v.nome} · ${v.placa}` : null;
}
function labelMotorista(id: string | null | undefined, fallback: string | null | undefined, motMap: Map<string, MotoristaMini>): string | null {
  if (id) {
    const m = motMap.get(id);
    if (m) return m.nome;
  }
  return fallback ?? null;
}

function ListaDiaria({
  data, agendamentos, trechosMap, veiMap, motMap, onEditar, onStatus, onCancelar, onDefinirIda, onDefinirRetorno,
}: {
  data: string;
  agendamentos: Agendamento[];
  trechosMap: TrechosMap;
  veiMap: Map<string, VeiculoMini>;
  motMap: Map<string, MotoristaMini>;
  onEditar: (a: Agendamento) => void;
  onStatus: (a: Agendamento, s: StatusAgendamento) => void;
  onCancelar: (a: Agendamento) => void;
  onDefinirIda: (a: Agendamento, trecho: TrechoView) => void;
  onDefinirRetorno: (a: Agendamento, trecho: TrechoView) => void;
}) {
  type Linha = { a: Agendamento; ida: TrechoView; retorno: TrechoView };

  const linhas = useMemo<Linha[]>(() => {
    return agendamentos.map((a) => {
      const t = (trechosMap[a.id] ?? { ida: null, retorno: null }) as {
        ida: import("@/lib/hemodialiseTrechos").TrechoHemodialise | null;
        retorno: import("@/lib/hemodialiseTrechos").TrechoHemodialise | null;
      };
      const { ida, retorno } = montarTrechosComFallback(
        {
          id: a.id,
          programacao_hemodialise_id: a.programacao_hemodialise_id ?? null,
          veiculo_id: a.veiculo_id ?? null,
          motorista_id: a.motorista_id ?? null,
          horario_saida: a.horario_saida ?? null,
          horario_retorno_previsto: a.horario_retorno_previsto ?? null,
          observacoes: a.observacoes ?? null,
        },
        t,
      );
      return { a, ida, retorno };
    });
  }, [agendamentos, trechosMap]);

  // Agrupamento: Município → Clínica → Horário (procedimento) → Pacientes
  type GrupoHorario = { horario: string; linhas: Linha[] };
  type GrupoClinica = { clinica: string; horarios: GrupoHorario[]; total: number };
  type GrupoMun = { municipio: string; clinicas: GrupoClinica[]; total: number };

  const grupos = useMemo<GrupoMun[]>(() => {
    const mapMun = new Map<string, Map<string, Map<string, Linha[]>>>();
    for (const l of linhas) {
      const mun = l.a.municipio_destino || "—";
      const cli = l.a.unidade_destino || "—";
      const hor = (l.a.horario_procedimento ?? "").slice(0, 5) || "—";
      if (!mapMun.has(mun)) mapMun.set(mun, new Map());
      const mc = mapMun.get(mun)!;
      if (!mc.has(cli)) mc.set(cli, new Map());
      const mh = mc.get(cli)!;
      if (!mh.has(hor)) mh.set(hor, []);
      mh.get(hor)!.push(l);
    }
    const out: GrupoMun[] = [];
    for (const [mun, mc] of mapMun) {
      const clinicas: GrupoClinica[] = [];
      let totalMun = 0;
      for (const [cli, mh] of mc) {
        const horarios: GrupoHorario[] = [];
        let totalCli = 0;
        for (const [hor, ls] of mh) {
          ls.sort((x, y) => (x.a.nome_paciente ?? "").localeCompare(y.a.nome_paciente ?? ""));
          horarios.push({ horario: hor, linhas: ls });
          totalCli += ls.length;
        }
        horarios.sort((a, b) => a.horario.localeCompare(b.horario));
        clinicas.push({ clinica: cli, horarios, total: totalCli });
        totalMun += totalCli;
      }
      clinicas.sort((a, b) => a.clinica.localeCompare(b.clinica));
      out.push({ municipio: mun, clinicas, total: totalMun });
    }
    out.sort((a, b) => a.municipio.localeCompare(b.municipio));
    return out;
  }, [linhas]);

  if (agendamentos.length === 0) {
    return (
      <div className="border rounded-lg bg-card p-10 text-center text-sm text-muted-foreground">
        Nenhum transporte de hemodiálise para {fmtBR(data)}.
      </div>
    );
  }

  const idaDefinida = (l: Linha) => l.ida.origem === "trecho" && !!l.ida.veiculo_id;
  const retDefinido = (l: Linha) => l.retorno.origem === "trecho" && !!l.retorno.veiculo_id;

  return (
    <div className="space-y-4">
      <div className="px-4 py-2 bg-muted/40 border rounded-lg text-sm font-semibold flex items-center justify-between">
        <span>Transportes de {fmtBR(data)}</span>
        <span className="text-xs text-muted-foreground">
          {linhas.length} paciente(s) · {grupos.length} município(s)
        </span>
      </div>

      {grupos.map((gm) => {
        const idaOk = gm.clinicas.reduce((n, c) => n + c.horarios.reduce((m, h) => m + h.linhas.filter(idaDefinida).length, 0), 0);
        const retOk = gm.clinicas.reduce((n, c) => n + c.horarios.reduce((m, h) => m + h.linhas.filter(retDefinido).length, 0), 0);
        const pend = gm.total - Math.min(idaOk, retOk);
        return (
          <div key={gm.municipio} className="border rounded-lg bg-card overflow-hidden">
            <div className="px-4 py-2 bg-primary/5 border-b flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">{gm.municipio}</div>
              <div className="flex flex-wrap gap-1 text-[11px]">
                <Badge variant="secondary">{gm.total} paciente(s)</Badge>
                <Badge variant="outline" className="border-success/40 text-success">Ida: {idaOk}/{gm.total}</Badge>
                <Badge variant="outline" className="border-success/40 text-success">Retorno: {retOk}/{gm.total}</Badge>
                {pend > 0 && <Badge variant="outline" className="border-warning/40 text-warning-foreground bg-warning/10">Pendências: {pend}</Badge>}
              </div>
            </div>

            {gm.clinicas.map((gc) => {
              const idaClinOk = gc.horarios.reduce((m, h) => m + h.linhas.filter(idaDefinida).length, 0);
              const retClinOk = gc.horarios.reduce((m, h) => m + h.linhas.filter(retDefinido).length, 0);
              return (
                <div key={gc.clinica} className="border-t">
                  <div className="px-4 py-1.5 bg-muted/20 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold">{gc.clinica}</div>
                    <div className="flex flex-wrap gap-1 text-[10px]">
                      <Badge variant="secondary" className="h-4">{gc.total} pac.</Badge>
                      <Badge variant="outline" className="h-4">{gc.horarios.length} horário(s)</Badge>
                      {(gc.total - idaClinOk) > 0 && <Badge variant="outline" className="h-4 border-warning/40 text-warning-foreground bg-warning/10">Ida pend.: {gc.total - idaClinOk}</Badge>}
                      {(gc.total - retClinOk) > 0 && <Badge variant="outline" className="h-4 border-warning/40 text-warning-foreground bg-warning/10">Ret. pend.: {gc.total - retClinOk}</Badge>}
                    </div>
                  </div>

                  {gc.horarios.map((gh) => {
                    const idaHorOk = gh.linhas.filter(idaDefinida).length;
                    const retHorOk = gh.linhas.filter(retDefinido).length;
                    return (
                      <div key={gh.horario} className="border-t">
                        <div className="px-4 py-1 bg-background flex items-center justify-between gap-2">
                          <div className="text-[11px] font-mono font-semibold">
                            {gh.horario} · <span className="text-muted-foreground font-sans font-normal">{gh.linhas.length} paciente(s)</span>
                          </div>
                          <div className="flex gap-1 text-[10px]">
                            <Badge variant="outline" className="h-4">Ida {idaHorOk}/{gh.linhas.length}</Badge>
                            <Badge variant="outline" className="h-4">Retorno {retHorOk}/{gh.linhas.length}</Badge>
                          </div>
                        </div>
                        <div className="divide-y">
                          {gh.linhas.map(({ a, ida, retorno }) => {
                            const acomp = getAcompanhantesPreenchidos(a);
                            const semTel = !a.telefone;
                            const semVei = !ida.veiculo_id || !retorno.veiculo_id;
                            return (
                              <div key={a.id} className="px-4 py-2 hover:bg-muted/10">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-[220px]">
                                    <div className="text-sm font-medium flex items-center gap-2">
                                      {a.nome_paciente}
                                      <StatusBadge status={a.status} />
                                      {acomp.length > 0 && (
                                        <Badge variant="outline" className="h-4 text-[10px]" title={acomp.map((x) => x.nome).join(", ")}>
                                          Acomp.: {acomp.length}
                                        </Badge>
                                      )}
                                      {semTel && <Badge variant="outline" className="h-4 text-[10px] border-warning/40 text-warning-foreground bg-warning/10"><PhoneOff className="h-2.5 w-2.5 mr-0.5" />sem tel.</Badge>}
                                      {semVei && <Badge variant="outline" className="h-4 text-[10px] border-warning/40 text-warning-foreground bg-warning/10">sem veículo</Badge>}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground font-mono">
                                      {a.cpf || "—"} {a.telefone ? `· ${a.telefone}` : ""}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap gap-3 text-[11px] min-w-[360px]">
                                    <TrechoInline titulo="Ida" trecho={ida} veiMap={veiMap} motMap={motMap} fallbackMotoristaNome={a.motorista_nome} />
                                    <TrechoInline titulo="Retorno" trecho={retorno} veiMap={veiMap} motMap={motMap} fallbackMotoristaNome={a.motorista_nome} />
                                  </div>

                                  <div className="flex flex-wrap gap-1">
                                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => onDefinirIda(a, ida)}>
                                      <ArrowRight className="h-3 w-3 mr-1" /> {ida.origem === "trecho" && ida.veiculo_id ? "Editar ida" : "Definir ida"}
                                    </Button>
                                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => onDefinirRetorno(a, retorno)}>
                                      <ArrowLeft className="h-3 w-3 mr-1" /> {retorno.origem === "trecho" && retorno.veiculo_id ? "Editar retorno" : "Definir retorno"}
                                    </Button>
                                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => onEditar(a)}>
                                      <RefreshCw className="h-3 w-3 mr-1" /> Editar
                                    </Button>
                                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => onStatus(a, "Confirmado")}>
                                      <CheckCircle2 className="h-3 w-3 mr-1" /> Confirmar
                                    </Button>
                                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => onStatus(a, "Faltou")}>
                                      <UserX className="h-3 w-3 mr-1" /> Falta
                                    </Button>
                                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => onStatus(a, "Sem contato")}>
                                      <PhoneOff className="h-3 w-3 mr-1" /> S/contato
                                    </Button>
                                    <Button size="sm" variant="destructive" className="h-7 text-[11px]" onClick={() => onCancelar(a)}>
                                      <X className="h-3 w-3 mr-1" /> Cancelar
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function TrechoInline({
  titulo, trecho, veiMap, motMap, fallbackMotoristaNome,
}: {
  titulo: "Ida" | "Retorno";
  trecho: TrechoView;
  veiMap: Map<string, VeiculoMini>;
  motMap: Map<string, MotoristaMini>;
  fallbackMotoristaNome: string | null;
}) {
  const vei = labelVeiculo(trecho.veiculo_id, veiMap);
  const mot = labelMotorista(trecho.motorista_id, fallbackMotoristaNome, motMap);
  const pendente = !trecho.veiculo_id;
  return (
    <div className={`rounded border px-2 py-1 ${pendente ? "border-warning/40 bg-warning/5" : "border-success/30 bg-success/5"}`}>
      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
        {titulo === "Ida" ? <ArrowRight className="h-3 w-3" /> : <ArrowLeft className="h-3 w-3" />}
        {titulo}
        {pendente
          ? <Badge variant="outline" className="h-3.5 text-[9px] border-warning/40 text-warning-foreground bg-warning/10">pendente</Badge>
          : <Badge variant="secondary" className="h-3.5 text-[9px]">definido</Badge>}
      </div>
      <div className="flex items-center gap-1"><Truck className="h-3 w-3 text-muted-foreground" /><span className={vei ? "" : "text-warning"}>{vei ?? "sem veículo"}</span></div>
      <div className="flex items-center gap-1"><User className="h-3 w-3 text-muted-foreground" /><span className={mot ? "" : "text-warning"}>{mot ?? "sem motorista"}</span></div>
    </div>
  );
}


function TrechoCells({
  trecho, veiMap, motMap, fallbackMotoristaNome,
}: {
  trecho: TrechoView;
  veiMap: Map<string, VeiculoMini>;
  motMap: Map<string, MotoristaMini>;
  fallbackMotoristaNome: string | null;
}) {
  const vei = labelVeiculo(trecho.veiculo_id, veiMap);
  const mot = labelMotorista(trecho.motorista_id, fallbackMotoristaNome, motMap);
  const badge =
    trecho.origem === "trecho" ? (
      <Badge variant="secondary" className="text-[9px] px-1 py-0 h-4">definido</Badge>
    ) : (
      <Badge variant="outline" className="text-[9px] px-1 py-0 h-4">fallback</Badge>
    );
  return (
    <>
      <td className="px-2 py-2">
        <div className="flex items-center gap-1">
          <Truck className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className={vei ? "" : "text-warning"}>{vei ?? "sem veículo"}</span>
        </div>
        <div className="mt-0.5">{badge}</div>
      </td>
      <td className="px-2 py-2">
        <div className="flex items-center gap-1">
          <User className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className={mot ? "" : "text-warning"}>{mot ?? "sem motorista"}</span>
        </div>
      </td>
    </>
  );
}

/* ============================ Dialog editar ============================ */

function EditarTransporteDialog({
  agendamento, veiculos, motoristas, onClose, onSaved,
}: {
  agendamento: Agendamento;
  veiculos: { id: string; nome: string; placa: string; capacidade: number }[];
  motoristas: { id: string; nome: string; telefone: string | null }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [veiculoId, setVeiculoId] = useState<string>(agendamento.veiculo_id ?? "");
  const [motoristaId, setMotoristaId] = useState<string>(agendamento.motorista_id ?? "");
  const [saida, setSaida] = useState<string>((agendamento.horario_saida ?? "").slice(0, 5));
  const [retorno, setRetorno] = useState<string>((agendamento.horario_retorno_previsto ?? "").slice(0, 5));
  const [saving, setSaving] = useState(false);

  async function salvar() {
    setSaving(true);
    try {
      const mot = motoristas.find((m) => m.id === motoristaId) ?? null;
      await atualizarAgendamento(agendamento.id, {
        veiculo_id: veiculoId || null,
        motorista_id: motoristaId || null,
        motorista_nome: mot?.nome ?? null,
        motorista_telefone: mot?.telefone ?? null,
        horario_saida: saida || null,
        horario_retorno_previsto: retorno || null,
      });
      toast.success("Transporte atualizado. A programação recorrente permanece intacta.");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar transporte — {agendamento.nome_paciente}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="rounded bg-muted/40 border px-2 py-1.5 text-xs">
            {fmtBR(agendamento.data_viagem)} · Sessão {agendamento.horario_procedimento?.slice(0,5)} · {agendamento.unidade_destino}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Veículo</Label>
              <Select value={veiculoId || "__none__"} onValueChange={(v) => setVeiculoId(v === "__none__" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— sem veículo —</SelectItem>
                  {veiculos.map((v) => <SelectItem key={v.id} value={v.id}>{v.nome} · {v.placa}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Motorista</Label>
              <Select value={motoristaId || "__none__"} onValueChange={(v) => setMotoristaId(v === "__none__" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— sem motorista —</SelectItem>
                  {motoristas.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Horário de saída</Label>
              <Input type="time" value={saida} onChange={(e) => setSaida(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Horário de retorno</Label>
              <Input type="time" value={retorno} onChange={(e) => setRetorno(e.target.value)} />
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Estas alterações valem apenas para este transporte. A programação recorrente do paciente
            permanece inalterada.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Fechar</Button>
          <Button onClick={salvar} disabled={saving}>{saving ? "Salvando…" : "Salvar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
