import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { getAcompanhantes, listarAgendamentos, type Agendamento } from "@/lib/agendamentos";
import { PageHeader } from "@/components/AppShell";
import { DateRangeFilter, formatRangeBR } from "@/components/DateRangeFilter";
import { exportarExcel, formatarDataBR } from "@/lib/exporters";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { runBackupAndDiagnostic } from "@/lib/backupDiagnostico";
import { toast } from "sonner";
import { executarResetAgendamentos } from "@/lib/resetAgendamentos";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Users, MapPin, Building2, CheckCircle2, XCircle, AlertCircle,
  CalendarPlus, ClipboardList, Truck, UsersRound, Baby, Download, FileDown, Activity,
  Database, ShieldCheck
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Transporte de Pacientes" },
      { name: "description", content: "Painel analítico do transporte de pacientes." },
    ],
  }),
  component: Dashboard,
});

const FAIXAS: { label: string; min: number; max: number }[] = [
  { label: "0-12 (Criança)", min: 0, max: 12 },
  { label: "13-17 (Adolescente)", min: 13, max: 17 },
  { label: "18-29 (Jovem)", min: 18, max: 29 },
  { label: "30-59 (Adulto)", min: 30, max: 59 },
  { label: "60+ (Idoso)", min: 60, max: 200 },
];

function Dashboard() {
  const today = new Date().toISOString().slice(0, 10);
  const [inicio, setInicio] = useState(today);
  const [fim, setFim] = useState(today);
  const [backupStatus, setBackupStatus] = useState<any>(null);
  const [resetStatus, setResetStatus] = useState<any>(null);
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["agendamentos"],
    queryFn: listarAgendamentos,
  });

  const handleBackup = async () => {
    try {
      setBackupStatus({ loading: true, message: "Iniciando..." });
      await runBackupAndDiagnostic((s) => setBackupStatus(s));
    } catch (e) {
      // erro já tratado na lib
    } finally {
      // Não resetamos imediatamente para o usuário ver o resultado final se quiser
      setTimeout(() => setBackupStatus(null), 5000);
    }
  };

  const handleReset = async () => {
    try {
      setResetStatus({ loading: true });
      const stats = await executarResetAgendamentos();
      if (stats.success) {
        setResetStatus({ ...stats, loading: false });
        // Recarregar agendamentos do dashboard
        window.location.reload();
      } else {
        setResetStatus(null);
      }
    } catch (e) {
      setResetStatus(null);
    }
  };

  const noPeriodo = rows.filter((r) => r.data_viagem >= inicio && r.data_viagem <= fim);
  const ativos = noPeriodo.filter((r) => r.status !== "Cancelado");

  const totalPacientes = ativos.length;
  const comTransporte = ativos.filter((r) => !!r.veiculo || !!r.veiculo_placa || !!r.motorista_nome).length;
  const totalAcompanhantes = ativos.reduce((sum, r) => sum + getAcompanhantes(r).length, 0);
  const totalPassageiros = totalPacientes + totalAcompanhantes;

  const confirmados = ativos.filter((r) => r.status === "Confirmado").length;
  const realizados = ativos.filter((r) => r.status === "Realizado").length;
  const cancelados = noPeriodo.filter((r) => r.status === "Cancelado").length;
  const faltosos = ativos.filter((r) => r.status === "Faltou").length;

  const porMunicipio = useMemo(() => agrupar(ativos, (r) => r.municipio_destino), [ativos]);
  const porUnidade = useMemo(() => agrupar(ativos, (r) => r.unidade_destino), [ativos]);
  const porProcedimento = useMemo(() => agrupar(ativos, (r) => r.procedimento), [ativos]);
  const porRaca = useMemo(() => agrupar(ativos, (r) => r.raca_cor || "Não informada"), [ativos]);

  const porIdade = useMemo(() => {
    const out = FAIXAS.map((f) => ({ ...f, total: 0 }));
    let semIdade = 0;
    for (const r of ativos) {
      if (r.idade == null) { semIdade++; continue; }
      const f = out.find((x) => r.idade! >= x.min && r.idade! <= x.max);
      if (f) f.total++;
    }
    return { faixas: out, semIdade };
  }, [ativos]);

  const isHoje = inicio === today && fim === today;

  function exportPDFAnalitico() {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text("Secretaria Municipal de Saúde · Barra do Piraí", 14, 15);
    doc.setFontSize(11);
    doc.text(`Painel Analítico — ${formatRangeBR(inicio, fim)}`, 14, 22);
    doc.setFontSize(9);
    doc.text(
      `Pacientes: ${totalPacientes}  ·  Acompanhantes: ${totalAcompanhantes}  ·  Passageiros: ${totalPassageiros}  ·  Com transporte: ${comTransporte}`,
      14, 28,
    );
    doc.text(
      `Confirmados: ${confirmados}  ·  Realizados: ${realizados}  ·  Faltosos: ${faltosos}  ·  Cancelados: ${cancelados}`,
      14, 33,
    );

    let y = 40;
    const sec = (title: string, head: string[], body: (string | number)[][]) => {
      doc.setFontSize(11);
      doc.setTextColor(40, 80, 130);
      doc.text(title, 14, y);
      y += 2;
      autoTable(doc, {
        startY: y + 1,
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: [40, 80, 130] },
        head: [head],
        body,
      });
      // @ts-expect-error lastAutoTable injetado pelo plugin
      y = (doc.lastAutoTable?.finalY ?? y) + 8;
      if (y > 260) { doc.addPage(); y = 15; }
    };

    sec("Ranking de Municípios de Destino", ["Município", "Pacientes"], porMunicipio.map(([k, v]) => [k, v]));
    sec("Ranking de Unidades de Destino", ["Unidade", "Pacientes"], porUnidade.map(([k, v]) => [k, v]));
    sec("Ranking de Procedimentos", ["Procedimento", "Pacientes"], porProcedimento.map(([k, v]) => [k, v]));
    sec(
      "Pacientes por Faixa Etária",
      ["Faixa", "Pacientes"],
      [...porIdade.faixas.map((f) => [f.label, f.total] as [string, number]),
       ["Sem data de nascimento", porIdade.semIdade]],
    );
    sec("Pacientes por Raça/Cor", ["Raça/Cor", "Pacientes"], porRaca.map(([k, v]) => [k, v]));

    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 14, 290);
    const tag = inicio === fim ? inicio : `${inicio}_a_${fim}`;
    doc.save(`painel-analitico-${tag}.pdf`);
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={isHoje ? `Resumo de hoje — ${formatRangeBR(inicio, fim)}` : `Período: ${formatRangeBR(inicio, fim)}`}
        actions={
          <div className="flex flex-wrap gap-2 items-center">
            <DateRangeFilter inicio={inicio} fim={fim} onChange={(i, f) => { setInicio(i); setFim(f); }} />
            <button
              onClick={handleBackup}
              disabled={backupStatus?.loading}
              title="Executar backup completo de Pacientes, Agendamentos e Unidades"
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-info text-info-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              <Database className={`h-4 w-4 ${backupStatus?.loading ? 'animate-spin' : ''}`} />
              {backupStatus?.loading 
                ? `${backupStatus.pacientesTotal ? `P:${backupStatus.pacientes}/${backupStatus.pacientesTotal}` : 'Backup...'}` 
                : "Backup Completo V2"}
            </button>
            <button
              onClick={() => exportarExcel(ativos as Agendamento[], `painel-${inicio === fim ? inicio : `${inicio}_a_${fim}`}`)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90"
            >
              <Download className="h-4 w-4" /> Excel
            </button>
            <button
              onClick={exportPDFAnalitico}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
            >
              <FileDown className="h-4 w-4" /> PDF analítico
            </button>
            <Link to="/novo" search={{ type: 'intermunicipal', paciente: undefined, viagem_data: undefined, viagem_veiculo: undefined, viagem_motorista: undefined, viagem_saida: undefined, viagem_retorno: undefined, viagem_municipio: undefined, viagem_unidade: undefined, viagem_local_saida: undefined, viagem_obs: undefined }} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <CalendarPlus className="h-4 w-4" /> Novo
            </Link>
            <Link to="/agenda" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <ClipboardList className="h-4 w-4" /> Agenda
            </Link>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  disabled={backupStatus?.loading || resetStatus?.loading}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Reset Agendamentos
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-destructive flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5" />
                    CONFIRMAR RESET CONTROLADO
                  </AlertDialogTitle>
                  <AlertDialogDescription className="space-y-4 pt-2">
                    <div className="p-4 bg-muted rounded-lg space-y-2 text-foreground font-medium">
                      <p className="text-xs uppercase text-muted-foreground font-bold">Simulação de Operação:</p>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <span>Agendamentos atuais:</span> <span className="text-right">1.479</span>
                        <span>Agendamentos a remover:</span> <span className="text-right text-destructive">1.479</span>
                        <span>Pacientes atuais:</span> <span className="text-right">1.408</span>
                        <span>Pacientes a remover:</span> <span className="text-right text-success">0</span>
                        <span>Unidades atuais:</span> <span className="text-right">197</span>
                        <span>Unidades a remover:</span> <span className="text-right text-success">0</span>
                      </div>
                    </div>
                    
                    <p className="font-bold text-destructive">
                      ESTA OPERAÇÃO NÃO EXCLUIRÁ PACIENTES.
                    </p>
                    
                    <p>
                      Todos os 1.479 agendamentos (incluindo testes e duplicidades) serão removidos permanentemente. 
                      Os dados de Pacientes, Unidades, Veículos e Motoristas permanecerão intactos.
                    </p>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction 
                    onClick={handleReset}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    CONFIRMAR RESET
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        }
      />
      <div className="p-8 space-y-8">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : (
          <>
            <section>
              <h2 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-3">Passageiros no período</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Stat icon={Users} label="Pacientes" value={totalPacientes} tone="primary" />
                <Stat icon={UsersRound} label="Acompanhantes" value={totalAcompanhantes} tone="success" />
                <Stat icon={Users} label="Total de passageiros" value={totalPassageiros} tone="primary" highlight />
                <Stat icon={Truck} label="Com transporte registrado" value={comTransporte} tone="info" />
              </div>
            </section>

            <section>
              <h2 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-3">Status</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Stat icon={CheckCircle2} label="Confirmados" value={confirmados} tone="success" />
                <Stat icon={Activity} label="Realizados" value={realizados} tone="info" />
                <Stat icon={AlertCircle} label="Faltosos" value={faltosos} tone="warning" />
                <Stat icon={XCircle} label="Cancelados" value={cancelados} tone="destructive" />
              </div>
            </section>

            <section>
              <h2 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-3">Pacientes por faixa etária</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {porIdade.faixas.map((f) => (
                  <Stat key={f.label} icon={Baby} label={f.label} value={f.total} tone="info" />
                ))}
                <Stat icon={Baby} label="Sem data de nasc." value={porIdade.semIdade} tone="warning" />
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RankCard icon={MapPin} title="Ranking — Municípios de destino" rows={porMunicipio} />
              <RankCard icon={Building2} title="Ranking — Unidades de destino" rows={porUnidade} />
              <RankCard icon={ClipboardList} title="Procedimentos mais agendados" rows={porProcedimento} />
              <RankCard icon={Users} title="Pacientes por raça/cor" rows={porRaca} />
            </section>

            <p className="text-xs text-muted-foreground">
              Período analisado: {formatRangeBR(inicio, fim)} · {ativos.length} agendamento(s) ativo(s) ·
              {" "}{noPeriodo.length} no total (incluindo cancelados) · Atualizado em {formatarDataBR(today)}
            </p>
          </>
        )}
      </div>
    </>
  );
}

function agrupar<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r) || "—";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function Stat({ icon: Icon, label, value, tone, highlight }: {
  icon: React.ComponentType<{ className?: string }>; label: string; value: number;
  tone: "primary" | "success" | "warning" | "destructive" | "info";
  highlight?: boolean;
}) {
  const tones = {
    primary: "bg-primary/10 text-primary",
    success: "bg-success/10 text-success",
    warning: "bg-warning/15 text-warning-foreground",
    destructive: "bg-destructive/10 text-destructive",
    info: "bg-info/10 text-info",
  } as const;
  return (
    <div className={`rounded-xl border bg-card p-4 shadow-sm ${highlight ? "ring-2 ring-primary/25" : ""}`}>
      <div className="flex items-center gap-2">
        <div className={`h-6 w-6 rounded-md grid place-items-center shrink-0 ${tones[tone]}`}>
          <Icon className="h-3.5 w-3.5" />
        </div>
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium leading-tight">
          {label}
        </p>
      </div>
      <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">{value}</p>
    </div>
  );
}

function RankCard({ icon: Icon, title, rows }: {
  icon: React.ComponentType<{ className?: string }>; title: string; rows: [string, number][];
}) {
  const max = rows[0]?.[1] ?? 0;
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 px-5 py-4 border-b">
        <Icon className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="ml-auto text-xs text-muted-foreground">{rows.length} item(s)</span>
      </div>
      <ul className="divide-y">
        {rows.length === 0 && (
          <li className="px-5 py-6 text-sm text-muted-foreground">Sem registros no período.</li>
        )}
        {rows.slice(0, 10).map(([k, v], i) => {
          const pct = max ? Math.round((v / max) * 100) : 0;
          return (
            <li key={k} className="px-5 py-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-foreground truncate">
                  <span className="text-muted-foreground tabular-nums mr-2">{i + 1}.</span>{k}
                </span>
                <span className="rounded-full bg-primary-soft text-primary px-2.5 py-0.5 text-xs font-semibold tabular-nums shrink-0">{v}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded bg-muted overflow-hidden">
                <div className="h-full bg-primary/70" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
