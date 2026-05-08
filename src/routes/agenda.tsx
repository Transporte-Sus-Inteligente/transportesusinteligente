import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listarAgendamentos } from "@/lib/agendamentos";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { useState } from "react";

export const Route = createFileRoute("/agenda")({
  head: () => ({
    meta: [
      { title: "Agenda Diária — Transporte de Pacientes" },
      { name: "description", content: "Lista diária agrupada por município, unidade e horário." },
    ],
  }),
  component: AgendaDiaria,
});

function AgendaDiaria() {
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const filtrados = rows
    .filter((r) => r.data_viagem === data)
    .sort((a, b) => a.horario_procedimento.localeCompare(b.horario_procedimento));

  const grupos = new Map<string, Map<string, typeof filtrados>>();
  for (const r of filtrados) {
    if (!grupos.has(r.municipio_destino)) grupos.set(r.municipio_destino, new Map());
    const m = grupos.get(r.municipio_destino)!;
    if (!m.has(r.unidade_destino)) m.set(r.unidade_destino, []);
    m.get(r.unidade_destino)!.push(r);
  }

  return (
    <>
      <PageHeader
        title="Agenda Diária"
        description="Visualize os pacientes agrupados por município, unidade e horário."
        actions={
          <input type="date" value={data} onChange={(e) => setData(e.target.value)}
            className="h-10 rounded-lg border bg-card px-3 text-sm" />
        }
      />
      <div className="p-8 space-y-6">
        {filtrados.length === 0 && (
          <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
            Nenhum agendamento para esta data.
          </div>
        )}

        {[...grupos.entries()].map(([mun, unidades]) => (
          <section key={mun} className="rounded-xl border bg-card overflow-hidden shadow-sm">
            <header className="bg-primary/5 border-b px-5 py-3">
              <h2 className="text-sm font-semibold text-primary">📍 {mun}</h2>
            </header>
            {[...unidades.entries()].map(([unidade, lista]) => (
              <div key={unidade} className="border-b last:border-b-0">
                <h3 className="px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground bg-muted/40">
                  {unidade}
                </h3>
                <table className="w-full text-sm">
                  <thead className="text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="text-left px-5 py-2 w-20">Horário</th>
                      <th className="text-left px-5 py-2">Paciente</th>
                      <th className="text-left px-5 py-2">Procedimento</th>
                      <th className="text-left px-5 py-2">Acompanhante</th>
                      <th className="text-left px-5 py-2 w-32">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((r) => (
                      <tr key={r.id} className="border-t">
                        <td className="px-5 py-3 font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                        <td className="px-5 py-3">
                          <div className="font-medium">{r.nome_paciente}</div>
                          <div className="text-xs text-muted-foreground">CNS {r.cns} · {r.telefone}</div>
                        </td>
                        <td className="px-5 py-3">{r.procedimento}</td>
                        <td className="px-5 py-3">
                          {r.necessita_acompanhante ? (r.nome_acompanhante || "Sim") : "—"}
                        </td>
                        <td className="px-5 py-3"><StatusBadge status={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
