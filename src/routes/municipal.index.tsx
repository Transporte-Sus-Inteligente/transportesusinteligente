import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, Truck, Building2 } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { listarAgendamentosPorTipo } from "@/lib/agendamentos";
import { TIPO_ATENDIMENTO_MUNICIPAL_LABEL, isTipoAtendimentoMunicipal } from "@/lib/transporte-municipal";

export const Route = createFileRoute("/municipal/")({
  head: () => ({
    meta: [
      { title: "Transporte Municipal — Barra do Piraí" },
      { name: "description", content: "Painel inicial do transporte municipal." },
    ],
  }),
  component: MunicipalIndex,
});

function MunicipalIndex() {
  const hoje = new Date().toISOString().slice(0, 10);
  const { data: rows = [] } = useQuery({
    queryKey: ["agendamentos", "municipal"],
    queryFn: () => listarAgendamentosPorTipo("municipal"),
  });
  const doDia = rows.filter((r) => r.data_viagem === hoje && r.status !== "Cancelado");
  const porTipo = new Map<string, number>();
  for (const r of doDia) {
    const t = r.tipo_atendimento_municipal;
    if (isTipoAtendimentoMunicipal(t)) porTipo.set(t, (porTipo.get(t) ?? 0) + 1);
  }

  return (
    <>
      <PageHeader
        title="Transporte Municipal"
        description="Atendimentos internos de Barra do Piraí — curativo, consulta, terapia, exame, procedimento e outros."
      />
      <div className="p-8 space-y-6 max-w-5xl">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            to="/municipal/novo"
            search={{ type: 'municipal', paciente: undefined }}
            className="rounded-xl border bg-card p-6 hover:border-primary transition-colors flex items-start gap-4"
          >
            <div className="h-10 w-10 rounded-lg bg-primary/10 grid place-items-center">
              <CalendarPlus className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold">Nova marcação municipal</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Buscar paciente, escolher tipo de atendimento e agendar transporte interno.
              </p>
            </div>
          </Link>
          <Link
            to="/municipal/viagens"
            className="rounded-xl border bg-card p-6 hover:border-primary transition-colors flex items-start gap-4"
          >
            <div className="h-10 w-10 rounded-lg bg-primary/10 grid place-items-center">
              <Truck className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold">Viagens municipais</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Veículos, motoristas, horários, bairros e ocupação das viagens internas.
              </p>
            </div>
          </Link>
        </div>

        <div className="rounded-xl border bg-card p-6">
          <h3 className="font-semibold flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" /> Hoje · {hoje.split("-").reverse().join("/")}
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            {doDia.length} atendimento(s) municipal(is) ativo(s).
          </p>
          {porTipo.size > 0 && (
            <ul className="mt-3 grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
              {[...porTipo.entries()].map(([tipo, n]) => (
                <li key={tipo} className="rounded border bg-muted/30 px-3 py-2">
                  <span className="font-medium">{TIPO_ATENDIMENTO_MUNICIPAL_LABEL[tipo as never] ?? tipo}</span>
                  <span className="ml-2 font-mono text-muted-foreground">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
