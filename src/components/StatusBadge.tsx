import type { StatusAgendamento } from "@/lib/agendamentos";

const COLORS: Record<StatusAgendamento, string> = {
  Solicitado: "bg-muted text-muted-foreground border-border",
  "Aguardando logistica": "bg-warning/15 text-warning-foreground border-warning/30",
  "Veiculo definido": "bg-info/10 text-info border-info/20",
  Agendado: "bg-info/10 text-info border-info/20",
  Confirmado: "bg-success/10 text-success border-success/20",
  Realizado: "bg-primary/10 text-primary border-primary/20",
  Faltou: "bg-warning/15 text-warning-foreground border-warning/30",
  Cancelado: "bg-destructive/10 text-destructive border-destructive/20",
  "Sem contato": "bg-muted text-muted-foreground border-border",
};

export function StatusBadge({ status }: { status: StatusAgendamento }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${COLORS[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}
