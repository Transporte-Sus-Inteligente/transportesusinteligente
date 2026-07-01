import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, Users, Building2, Info } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { listarProgramacoesHemodialise, MUNICIPIOS_HEMODIALISE } from "@/lib/hemodialise";

export const Route = createFileRoute("/hemodialise/")({
  head: () => ({ meta: [{ title: "Painel de Hemodiálise" }] }),
  component: HemodialisePainel,
});

function HemodialisePainel() {
  const { data: progs = [], isLoading } = useQuery({
    queryKey: ["programacoes_hemodialise"],
    queryFn: listarProgramacoesHemodialise,
  });

  const ativos = progs.filter((p) => p.ativo);
  const pacientesUnicos = new Set(ativos.map((p) => p.paciente_id)).size;
  const porMunicipio = new Map<string, number>();
  for (const m of MUNICIPIOS_HEMODIALISE) porMunicipio.set(m, 0);
  for (const p of ativos) porMunicipio.set(p.municipio_clinica, (porMunicipio.get(p.municipio_clinica) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title="Hemodiálise"
        description="Programações recorrentes de transporte para clínicas de hemodiálise."
      />
      <div className="p-8 space-y-6 max-w-5xl">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border bg-card p-5">
            <div className="text-xs text-muted-foreground">Programações ativas</div>
            <div className="text-2xl font-semibold mt-1">{isLoading ? "…" : ativos.length}</div>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <div className="text-xs text-muted-foreground">Pacientes em programa</div>
            <div className="text-2xl font-semibold mt-1">{isLoading ? "…" : pacientesUnicos}</div>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <div className="text-xs text-muted-foreground">Total (ativas + inativas)</div>
            <div className="text-2xl font-semibold mt-1">{isLoading ? "…" : progs.length}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            to="/hemodialise/pacientes/novo"
            className="rounded-xl border bg-card p-6 hover:border-primary transition-colors flex items-start gap-4"
          >
            <div className="h-10 w-10 rounded-lg bg-primary/10 grid place-items-center">
              <CalendarPlus className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold">Nova programação</h3>
              <p className="text-xs text-muted-foreground mt-1">Cadastrar programa recorrente de um paciente.</p>
            </div>
          </Link>
          <Link
            to="/hemodialise/pacientes"
            className="rounded-xl border bg-card p-6 hover:border-primary transition-colors flex items-start gap-4"
          >
            <div className="h-10 w-10 rounded-lg bg-primary/10 grid place-items-center">
              <Users className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold">Pacientes hemodiálise</h3>
              <p className="text-xs text-muted-foreground mt-1">Listar, editar e inativar programações.</p>
            </div>
          </Link>
        </div>

        <div className="rounded-xl border bg-card p-6">
          <h3 className="font-semibold flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" /> Programações ativas por município
          </h3>
          <ul className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
            {[...porMunicipio.entries()].map(([m, n]) => (
              <li key={m} className="rounded border bg-muted/30 px-3 py-2 flex items-center justify-between">
                <span className="font-medium">{m}</span>
                <span className="font-mono text-muted-foreground">{n}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-md border border-info/40 bg-info/5 p-3 text-xs flex items-start gap-2">
          <Info className="h-4 w-4 text-info shrink-0 mt-0.5" />
          <span>
            A geração automática das sessões (agendamentos por dia) será liberada em uma próxima etapa.
            Nesta fase, apenas o cadastro e edição das programações estão disponíveis.
          </span>
        </div>
      </div>
    </>
  );
}
