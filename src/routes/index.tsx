import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listarAgendamentos } from "@/lib/agendamentos";
import { PageHeader } from "@/components/AppShell";
import { Users, MapPin, Building2, CheckCircle2, XCircle, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Transporte de Pacientes" },
      { name: "description", content: "Resumo diário do transporte de pacientes." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const today = new Date().toISOString().slice(0, 10);
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["agendamentos"],
    queryFn: listarAgendamentos,
  });

  const hoje = rows.filter((r) => r.data_viagem === today);
  const totalHoje = hoje.length;
  const confirmados = hoje.filter((r) => r.status === "Confirmado").length;
  const cancelados = hoje.filter((r) => r.status === "Cancelado").length;
  const faltosos = hoje.filter((r) => r.status === "Faltou").length;

  const porMunicipio = agrupar(hoje, (r) => r.municipio_destino);
  const porUnidade = agrupar(hoje, (r) => r.unidade_destino);

  return (
    <>
      <PageHeader title="Dashboard" description={`Resumo de hoje — ${formatBR(today)}`} />
      <div className="p-8 space-y-8">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : (
          <>
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat icon={Users} label="Pacientes hoje" value={totalHoje} tone="primary" />
              <Stat icon={CheckCircle2} label="Confirmados" value={confirmados} tone="success" />
              <Stat icon={AlertCircle} label="Faltosos" value={faltosos} tone="warning" />
              <Stat icon={XCircle} label="Cancelados" value={cancelados} tone="destructive" />
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ListCard icon={MapPin} title="Pacientes por município" rows={porMunicipio} />
              <ListCard icon={Building2} title="Pacientes por unidade" rows={porUnidade} />
            </section>
          </>
        )}
      </div>
    </>
  );
}

function agrupar<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function Stat({ icon: Icon, label, value, tone }: {
  icon: React.ComponentType<{ className?: string }>; label: string; value: number;
  tone: "primary" | "success" | "warning" | "destructive";
}) {
  const tones = {
    primary: "bg-primary-soft text-primary",
    success: "bg-success/10 text-success",
    warning: "bg-warning/15 text-warning-foreground",
    destructive: "bg-destructive/10 text-destructive",
  } as const;
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium">{label}</p>
          <p className="mt-2 text-3xl font-semibold text-foreground tabular-nums">{value}</p>
        </div>
        <div className={`h-10 w-10 rounded-lg grid place-items-center ${tones[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

function ListCard({ icon: Icon, title, rows }: {
  icon: React.ComponentType<{ className?: string }>; title: string; rows: [string, number][];
}) {
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 px-5 py-4 border-b">
        <Icon className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      <ul className="divide-y">
        {rows.length === 0 && (
          <li className="px-5 py-6 text-sm text-muted-foreground">Sem registros para hoje.</li>
        )}
        {rows.map(([k, v]) => (
          <li key={k} className="flex items-center justify-between px-5 py-3 text-sm">
            <span className="text-foreground">{k}</span>
            <span className="rounded-full bg-primary-soft text-primary px-2.5 py-0.5 text-xs font-semibold tabular-nums">{v}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function formatBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
