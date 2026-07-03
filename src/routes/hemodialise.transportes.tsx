import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Calendar, Filter, Truck, User, MapPin, Building2, Users as UsersIcon,
  AlertTriangle, RefreshCw, X, CheckCircle2, PhoneOff, UserX,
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
import { ocupacaoDaViagem } from "@/lib/viagens";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/hemodialise/transportes")({
  head: () => ({ meta: [{ title: "Agenda de Transportes — Hemodiálise" }] }),
  component: AgendaTransportesHemodialise,
});

type ModoView = "diario" | "semanal";
type Agrupamento = "veiculo" | "municipio" | "clinica" | "motorista";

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
  const dow = dt.getUTCDay(); // 0 = dom
  const seg = (dow + 6) % 7; // dias desde segunda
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
  const [agrupamento, setAgrupamento] = useState<Agrupamento>("veiculo");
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

  // Modal de edição
  const [editando, setEditando] = useState<Agendamento | null>(null);

  if (!pode) {
    return <div className="p-10 text-sm text-muted-foreground">Acesso restrito a Administrador, Logística e Marcação.</div>;
  }

  const invalidate = () => qc.invalidateQueries({ queryKey: ["agendamentos_hemodialise"] });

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
        description="Operação diária do transporte sanitário. Alterações não afetam a programação recorrente."
      />

      <div className="p-6 space-y-4 max-w-[1400px]">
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

          {modo === "diario" && (
            <div className="ml-auto flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">Agrupar por:</span>
              <Select value={agrupamento} onValueChange={(v) => setAgrupamento(v as Agrupamento)}>
                <SelectTrigger className="w-40 h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="veiculo">Veículo</SelectItem>
                  <SelectItem value="municipio">Município</SelectItem>
                  <SelectItem value="clinica">Clínica</SelectItem>
                  <SelectItem value="motorista">Motorista</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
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
          <VisaoDiaria
            data={dataRef}
            agendamentos={filtrados}
            veiMap={veiMap}
            motMap={motMap}
            allAgs={ags}
            agrupamento={agrupamento}
            onEditar={setEditando}
            onStatus={acaoStatus}
            onCancelar={acaoCancelar}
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

/* ============================ Visão Diária ============================ */

function VisaoDiaria({
  data, agendamentos, veiMap, motMap, allAgs, agrupamento, onEditar, onStatus, onCancelar,
}: {
  data: string;
  agendamentos: Agendamento[];
  veiMap: Map<string, { id: string; nome: string; placa: string; capacidade: number }>;
  motMap: Map<string, { id: string; nome: string; telefone: string | null }>;
  allAgs: Agendamento[];
  agrupamento: Agrupamento;
  onEditar: (a: Agendamento) => void;
  onStatus: (a: Agendamento, s: StatusAgendamento) => void;
  onCancelar: (a: Agendamento) => void;
}) {
  const grupos = useMemo(() => {
    const mp = new Map<string, { label: string; itens: Agendamento[] }>();
    for (const a of agendamentos) {
      let key = "—"; let label = "—";
      if (agrupamento === "veiculo") {
        key = a.veiculo_id ?? "sem_veiculo";
        const v = a.veiculo_id ? veiMap.get(a.veiculo_id) : null;
        label = v ? `${v.nome} · ${v.placa}` : "Sem veículo atribuído";
      } else if (agrupamento === "municipio") {
        key = a.municipio_destino ?? "—"; label = a.municipio_destino ?? "—";
      } else if (agrupamento === "clinica") {
        key = a.unidade_destino ?? "—"; label = a.unidade_destino ?? "—";
      } else {
        key = a.motorista_id ?? a.motorista_nome ?? "sem_motorista";
        label = a.motorista_nome ?? (a.motorista_id ? motMap.get(a.motorista_id)?.nome ?? "—" : "Sem motorista");
      }
      const g = mp.get(key) ?? { label, itens: [] };
      g.itens.push(a); mp.set(key, g);
    }
    for (const g of mp.values()) {
      g.itens.sort((a, b) => (a.horario_saida ?? "").localeCompare(b.horario_saida ?? ""));
    }
    return [...mp.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label));
  }, [agendamentos, agrupamento, veiMap, motMap]);

  if (agendamentos.length === 0) {
    return (
      <div className="border rounded-lg bg-card p-10 text-center text-sm text-muted-foreground">
        Nenhum transporte de hemodiálise para {fmtBR(data)}.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {grupos.map(([key, g]) => (
        <div key={key} className="border rounded-lg bg-card overflow-hidden">
          <div className="px-4 py-2 bg-muted/40 border-b text-sm font-semibold flex items-center justify-between">
            <span>{g.label}</span>
            <span className="text-xs text-muted-foreground">{g.itens.length} transporte(s)</span>
          </div>
          <div className="divide-y">
            {g.itens.map((a) => (
              <CardTransporte
                key={a.id}
                a={a}
                veiMap={veiMap}
                motMap={motMap}
                allAgs={allAgs}
                onEditar={onEditar}
                onStatus={onStatus}
                onCancelar={onCancelar}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ============================ Card ============================ */

function CardTransporte({
  a, veiMap, motMap, allAgs, onEditar, onStatus, onCancelar,
}: {
  a: Agendamento;
  veiMap: Map<string, { id: string; nome: string; placa: string; capacidade: number }>;
  motMap: Map<string, { id: string; nome: string; telefone: string | null }>;
  allAgs: Agendamento[];
  onEditar: (a: Agendamento) => void;
  onStatus: (a: Agendamento, s: StatusAgendamento) => void;
  onCancelar: (a: Agendamento) => void;
}) {
  const vei = a.veiculo_id ? veiMap.get(a.veiculo_id) ?? null : null;
  const mot = a.motorista_id ? motMap.get(a.motorista_id) ?? null : null;
  const acomp = getAcompanhantesPreenchidos(a);

  const ocup = vei && a.horario_saida && a.horario_retorno_previsto
    ? ocupacaoDaViagem(vei, allAgs, a.data_viagem, vei.id, a.horario_saida, a.horario_retorno_previsto)
    : null;

  // Conflitos: outra viagem do mesmo veículo, mesma data, período sobreposto e diferente
  const conflito = useMemo(() => {
    if (!vei || !a.horario_saida || !a.horario_retorno_previsto) return null;
    const toMin = (t: string) => {
      const m = t.match(/^(\d{1,2}):(\d{2})/); if (!m) return null;
      return Number(m[1]) * 60 + Number(m[2]);
    };
    const s = toMin(a.horario_saida); const r = toMin(a.horario_retorno_previsto);
    if (s === null || r === null) return null;
    for (const o of allAgs) {
      if (o.id === a.id) continue;
      if (o.veiculo_id !== vei.id) continue;
      if (o.data_viagem !== a.data_viagem) continue;
      if (o.status === "Cancelado") continue;
      if (!o.horario_saida || !o.horario_retorno_previsto) continue;
      const os = toMin(o.horario_saida); const or = toMin(o.horario_retorno_previsto);
      if (os === null || or === null) continue;
      if (os === s && or === r) continue; // mesma viagem
      if (os < r && s < or) return `${o.horario_saida.slice(0,5)}–${o.horario_retorno_previsto.slice(0,5)}`;
    }
    return null;
  }, [a, vei, allAgs]);

  return (
    <div className="p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-sm font-semibold truncate">{a.nome_paciente}</div>
            <StatusBadge status={a.status} />
            <Badge variant="outline" className="text-[10px]">Origem: Programação de Hemodiálise</Badge>
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            CPF {a.cpf || "—"} · Tel {a.telefone || "—"}
          </div>
        </div>
        <div className="text-right text-xs">
          <div className="font-mono text-sm">
            Sessão {a.horario_procedimento?.slice(0, 5) ?? "—"}
          </div>
          <div className="text-muted-foreground">
            Saída {a.horario_saida?.slice(0,5) ?? "—"} → Retorno {a.horario_retorno_previsto?.slice(0,5) ?? "—"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-muted-foreground" /> {a.municipio_destino}</div>
        <div className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-muted-foreground" /> {a.unidade_destino}</div>
        <div className="flex items-center gap-1.5"><Truck className="h-3.5 w-3.5 text-muted-foreground" /> {vei ? `${vei.nome} · ${vei.placa}` : <span className="text-warning">sem veículo</span>}</div>
        <div className="flex items-center gap-1.5"><User className="h-3.5 w-3.5 text-muted-foreground" /> {mot?.nome ?? a.motorista_nome ?? <span className="text-warning">sem motorista</span>}</div>
      </div>

      {(acomp.length > 0 || ocup) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {acomp.length > 0 && (
            <Badge variant="secondary" className="gap-1"><UsersIcon className="h-3 w-3" />{acomp.length} acompanhante(s): {acomp.map(x => x.nome).join(", ")}</Badge>
          )}
          {ocup && (
            <Badge variant={ocup.lotado ? "destructive" : "outline"} className="gap-1">
              Ocupação {ocup.ocupados}/{ocup.capacidade} · {ocup.restantes} vaga(s)
            </Badge>
          )}
        </div>
      )}

      {a.observacoes && (
        <div className="text-xs bg-muted/40 border rounded px-2 py-1.5">{a.observacoes}</div>
      )}

      {conflito && (
        <div className="text-xs rounded border border-warning/50 bg-warning/10 text-warning-foreground px-2 py-1.5 flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5" /> Sobreposição com viagem {conflito} no mesmo veículo.
        </div>
      )}
      {ocup?.lotado && (
        <div className="text-xs rounded border border-destructive/50 bg-destructive/10 px-2 py-1.5 flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5" /> Veículo lotado nesta viagem.
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 pt-1">
        <Button size="sm" variant="outline" onClick={() => onEditar(a)}>
          <RefreshCw className="h-3.5 w-3.5 mr-1" /> Reatribuir / Editar
        </Button>
        <Button size="sm" variant="outline" onClick={() => onStatus(a, "Confirmado")}>
          <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Confirmar
        </Button>
        <Button size="sm" variant="outline" onClick={() => onStatus(a, "Faltou")}>
          <UserX className="h-3.5 w-3.5 mr-1" /> Falta
        </Button>
        <Button size="sm" variant="outline" onClick={() => onStatus(a, "Sem contato")}>
          <PhoneOff className="h-3.5 w-3.5 mr-1" /> Sem contato
        </Button>
        <Button size="sm" variant="destructive" onClick={() => onCancelar(a)}>
          <X className="h-3.5 w-3.5 mr-1" /> Cancelar
        </Button>
      </div>
    </div>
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
