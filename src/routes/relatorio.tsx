import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getAcompanhantes, listarAgendamentos } from "@/lib/agendamentos";
import { gerarRelatorioPDF, formatarDataBR, exportarExcel } from "@/lib/exporters";
import { PageHeader } from "@/components/AppShell";
import { DateRangeFilter, formatRangeBR } from "@/components/DateRangeFilter";
import { Printer, FileDown, Download } from "lucide-react";

export const Route = createFileRoute("/relatorio")({
  head: () => ({
    meta: [
      { title: "Relatório de Transporte — Saúde Municipal" },
      { name: "description", content: "Relatório diário de transporte de pacientes para impressão." },
    ],
  }),
  component: Relatorio,
});

function Relatorio() {
  const hoje = new Date().toISOString().slice(0, 10);
  const [inicio, setInicio] = useState(hoje);
  const [fim, setFim] = useState(hoje);
  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const filtrados = rows
    .filter((r) => r.data_viagem >= inicio && r.data_viagem <= fim && r.status !== "Cancelado")
    .sort((a, b) =>
      a.data_viagem.localeCompare(b.data_viagem) ||
      a.municipio_destino.localeCompare(b.municipio_destino) ||
      a.unidade_destino.localeCompare(b.unidade_destino) ||
      a.horario_procedimento.localeCompare(b.horario_procedimento)
    );

  const totalPacientes = filtrados.length;
  const totalAcomp = filtrados.reduce((s, r) => s + getAcompanhantes(r).length, 0);
  const totalPassageiros = totalPacientes + totalAcomp;

  // Agrupa por data > município > unidade
  const grupos = new Map<string, Map<string, Map<string, typeof filtrados>>>();
  for (const r of filtrados) {
    if (!grupos.has(r.data_viagem)) grupos.set(r.data_viagem, new Map());
    const dia = grupos.get(r.data_viagem)!;
    if (!dia.has(r.municipio_destino)) dia.set(r.municipio_destino, new Map());
    const m = dia.get(r.municipio_destino)!;
    if (!m.has(r.unidade_destino)) m.set(r.unidade_destino, []);
    m.get(r.unidade_destino)!.push(r);
  }

  const periodoLabel = formatRangeBR(inicio, fim);
  const fileTag = inicio === fim ? inicio : `${inicio}_a_${fim}`;

  return (
    <>
      <PageHeader
        title="Relatório de Transporte"
        description="Visualize por dia ou período. Imprima ou exporte."
        actions={
          <div className="flex flex-wrap gap-2">
            <DateRangeFilter inicio={inicio} fim={fim} onChange={(i, f) => { setInicio(i); setFim(f); }} />
            <button onClick={() => exportarExcel(filtrados, `relatorio-${fileTag}`)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90">
              <Download className="h-4 w-4" /> Excel
            </button>
            <button onClick={() => gerarRelatorioPDF(filtrados, inicio, fim)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <FileDown className="h-4 w-4" /> PDF
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <Printer className="h-4 w-4" /> Imprimir
            </button>
          </div>
        }
      />

      <div className="p-8 print-area">
        <div className="max-w-6xl mx-auto bg-card rounded-xl border shadow-sm p-10 print:shadow-none print:border-0 print:p-0">
          <header className="border-b pb-4 mb-6">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Secretaria Municipal de Saúde · Barra do Piraí</p>
            <h1 className="text-2xl font-bold mt-1">Relatório de Transporte de Pacientes</h1>
            <p className="text-sm text-muted-foreground mt-1">Período: <strong>{periodoLabel}</strong></p>
            <div className="grid grid-cols-3 gap-4 mt-4 text-center text-sm">
              <div className="rounded border p-2"><div className="text-xs text-muted-foreground">Pacientes</div><div className="font-bold text-lg">{totalPacientes}</div></div>
              <div className="rounded border p-2"><div className="text-xs text-muted-foreground">Acompanhantes</div><div className="font-bold text-lg">{totalAcomp}</div></div>
              <div className="rounded border p-2 bg-primary/5"><div className="text-xs text-muted-foreground">Total passageiros</div><div className="font-bold text-lg text-primary">{totalPassageiros}</div></div>
            </div>
          </header>

          {filtrados.length === 0 && (
            <p className="text-center text-muted-foreground py-12">Nenhum paciente programado neste período.</p>
          )}

          {[...grupos.entries()].map(([dia, municipios]) => (
            <section key={dia} className="mb-10">
              <h2 className="text-base font-bold border-b border-foreground/30 pb-1 mb-3">📅 {formatarDataBR(dia)}</h2>
              {[...municipios.entries()].map(([mun, unidades]) => (
                <div key={mun} className="mb-6 ml-2">
                  <h3 className="text-sm font-bold text-primary mb-2">📍 {mun}</h3>
                  {[...unidades.entries()].map(([unidade, lista]) => (
                    <div key={unidade} className="mb-4">
                      <h4 className="text-sm font-semibold mb-2">Unidade SUS: {unidade}</h4>
                      <table className="w-full text-xs border">
                        <thead className="bg-muted/60">
                          <tr>
                            <th className="text-left px-2 py-1.5 border w-14">Hora</th>
                            <th className="text-left px-2 py-1.5 border">Paciente</th>
                            <th className="text-left px-2 py-1.5 border">CPF</th>
                            <th className="text-left px-2 py-1.5 border w-12">Idade</th>
                            <th className="text-left px-2 py-1.5 border w-20">CEP</th>
                            <th className="text-left px-2 py-1.5 border">CNS</th>
                            <th className="text-left px-2 py-1.5 border w-20">Raça/Cor</th>
                            <th className="text-left px-2 py-1.5 border">Procedimento</th>
                            <th className="text-left px-2 py-1.5 border">Acompanhantes</th>
                            <th className="text-left px-2 py-1.5 border">Veículo / Motorista</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lista.map((r) => {
                            const acomp = getAcompanhantes(r);
                            return (
                              <tr key={r.id}>
                                <td className="px-2 py-1.5 border font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                                <td className="px-2 py-1.5 border font-medium">{r.nome_paciente}</td>
                                <td className="px-2 py-1.5 border">{r.cpf}</td>
                                <td className="px-2 py-1.5 border tabular-nums">{r.idade ?? "—"}</td>
                                <td className="px-2 py-1.5 border">{r.cep ?? "—"}</td>
                                <td className="px-2 py-1.5 border">{r.cns ?? "—"}</td>
                                <td className="px-2 py-1.5 border">{r.raca_cor ?? "—"}</td>
                                <td className="px-2 py-1.5 border">{r.procedimento}</td>
                                <td className="px-2 py-1.5 border">
                                  {acomp.length === 0 ? "—" : acomp.map((a, i) => (
                                    <div key={i}>{i + 1}. {a.nome}{a.vinculo ? ` (${a.vinculo})` : ""}</div>
                                  ))}
                                </td>
                                <td className="px-2 py-1.5 border">
                                  {[r.veiculo, r.veiculo_placa, r.motorista_nome].filter(Boolean).join(" · ") || "—"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              ))}
            </section>
          ))}

          <footer className="mt-8 pt-4 border-t text-xs text-muted-foreground flex justify-between">
            <span>Emitido em {new Date().toLocaleString("pt-BR")}</span>
            <span>Secretaria Municipal de Saúde · Barra do Piraí</span>
          </footer>
        </div>
      </div>
    </>
  );
}
