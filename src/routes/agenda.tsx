import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getAcompanhantes, listarAgendamentos } from "@/lib/agendamentos";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { useState } from "react";
import { Truck } from "lucide-react";
import { DateRangeFilter, formatRangeBR } from "@/components/DateRangeFilter";

export const Route = createFileRoute("/agenda")({
  head: () => ({
    meta: [
      { title: "Agenda Diária — Transporte de Pacientes" },
      { name: "description", content: "Agenda de transporte agrupada por data, município e unidade de destino." },
    ],
  }),
  component: AgendaDiaria,
});

function AgendaDiaria() {
  const hoje = new Date().toISOString().slice(0, 10);
  const [inicio, setInicio] = useState(hoje);
  const [fim, setFim] = useState(hoje);
  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const filtrados = rows
    .filter((r) => r.data_viagem >= inicio && r.data_viagem <= fim)
    .sort((a, b) =>
      a.data_viagem.localeCompare(b.data_viagem) ||
      a.horario_procedimento.localeCompare(b.horario_procedimento)
    );

  const totalPacientes = filtrados.filter((r) => r.status !== "Cancelado").length;
  const totalAcomp = filtrados
    .filter((r) => r.status !== "Cancelado")
    .reduce((s, r) => s + getAcompanhantes(r).length, 0);

  const grupos = new Map<string, Map<string, Map<string, typeof filtrados>>>();
  for (const r of filtrados) {
    if (!grupos.has(r.data_viagem)) grupos.set(r.data_viagem, new Map());
    const dia = grupos.get(r.data_viagem)!;
    if (!dia.has(r.municipio_destino)) dia.set(r.municipio_destino, new Map());
    const m = dia.get(r.municipio_destino)!;
    if (!m.has(r.unidade_destino)) m.set(r.unidade_destino, []);
    m.get(r.unidade_destino)!.push(r);
  }

  return (
    <>
      <PageHeader
        title="Agenda"
        description={`${formatRangeBR(inicio, fim)} · ${totalPacientes} pacientes · ${totalAcomp} acompanhantes · ${totalPacientes + totalAcomp} passageiros`}
        actions={
          <DateRangeFilter inicio={inicio} fim={fim} onChange={(i, f) => { setInicio(i); setFim(f); }} />
        }
      />

      <div className="p-8 space-y-6">
        {filtrados.length === 0 && (
          <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
            Nenhum agendamento neste período.
          </div>
        )}

        {[...grupos.entries()].map(([dia, municipios]) => (
          <div key={dia} className="space-y-3">
            <h2 className="text-sm font-bold text-foreground">📅 {formatRangeBR(dia, dia)}</h2>
            {[...municipios.entries()].map(([mun, unidades]) => (
              <section key={mun} className="rounded-xl border bg-card overflow-hidden shadow-sm">
                <header className="bg-primary/5 border-b px-5 py-3">
                  <h3 className="text-sm font-semibold text-primary">📍 {mun}</h3>
                </header>
                {[...unidades.entries()].map(([unidade, lista]) => (
                  <div key={unidade} className="border-b last:border-b-0">
                    <h4 className="px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground bg-muted/40">
                      {unidade}
                    </h4>
                    <table className="w-full text-sm">
                      <thead className="text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="text-left px-5 py-2 w-20">Horário</th>
                          <th className="text-left px-5 py-2">Paciente</th>
                          <th className="text-left px-5 py-2 w-16">Idade</th>
                          <th className="text-left px-5 py-2">Procedimento</th>
                          <th className="text-left px-5 py-2 w-16">Acomp.</th>
                          <th className="text-left px-5 py-2">Transporte</th>
                          <th className="text-left px-5 py-2 w-32">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lista.map((r) => {
                          const acomp = getAcompanhantes(r);
                          return (
                            <tr key={r.id} className="border-t">
                              <td className="px-5 py-3 font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                              <td className="px-5 py-3">
                                <div className="font-medium">{r.nome_paciente}</div>
                                <div className="text-xs text-muted-foreground">CPF {r.cpf} · {r.telefone}</div>
                              </td>
                              <td className="px-5 py-3 text-xs tabular-nums">{r.idade !== null ? r.idade : "—"}</td>
                              <td className="px-5 py-3">{r.procedimento}</td>
                              <td className="px-5 py-3 tabular-nums">{acomp.length}</td>
                              <td className="px-5 py-3 text-xs">
                                {r.veiculo || r.veiculo_placa || r.motorista_nome ? (
                                  <span className="inline-flex items-center gap-1 text-success">
                                    <Truck className="h-3.5 w-3.5" />
                                    {[r.veiculo_placa, r.motorista_nome].filter(Boolean).join(" · ") || "✓"}
                                  </span>
                                ) : <span className="text-muted-foreground">—</span>}
                              </td>
                              <td className="px-5 py-3"><StatusBadge status={r.status} /></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ))}
              </section>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
