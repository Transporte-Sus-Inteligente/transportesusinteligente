import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listarAgendamentos } from "@/lib/agendamentos";
import { gerarRelatorioPDF, formatarDataBR } from "@/lib/exporters";
import { PageHeader } from "@/components/AppShell";
import { Printer, FileDown } from "lucide-react";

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
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const filtrados = rows
    .filter((r) => r.data_viagem === data && r.status !== "Cancelado")
    .sort((a, b) =>
      a.municipio_destino.localeCompare(b.municipio_destino) ||
      a.unidade_destino.localeCompare(b.unidade_destino) ||
      a.horario_procedimento.localeCompare(b.horario_procedimento)
    );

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
        title="Relatório de Transporte"
        description="Página otimizada para impressão e exportação em PDF."
        actions={
          <div className="flex gap-2">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)}
              className="h-10 rounded-lg border bg-card px-3 text-sm" />
            <button onClick={() => gerarRelatorioPDF(filtrados, data)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <FileDown className="h-4 w-4" /> Baixar PDF
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <Printer className="h-4 w-4" /> Imprimir
            </button>
          </div>
        }
      />

      <div className="p-8 print-area">
        <div className="max-w-5xl mx-auto bg-card rounded-xl border shadow-sm p-10 print:shadow-none print:border-0 print:p-0">
          <header className="border-b pb-4 mb-6">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Secretaria Municipal de Saúde · Barra do Piraí</p>
            <h1 className="text-2xl font-bold mt-1">Relatório de Transporte de Pacientes</h1>
            <p className="text-sm text-muted-foreground mt-1">Data: <strong>{formatarDataBR(data)}</strong> · Total: {filtrados.length} pacientes</p>
          </header>

          {filtrados.length === 0 && (
            <p className="text-center text-muted-foreground py-12">Nenhum paciente programado nesta data.</p>
          )}

          {[...grupos.entries()].map(([mun, unidades]) => (
            <section key={mun} className="mb-8">
              <h2 className="text-base font-bold text-primary border-b border-primary/30 pb-1 mb-3">📍 Município: {mun}</h2>
              {[...unidades.entries()].map(([unidade, lista]) => (
                <div key={unidade} className="mb-4">
                  <h3 className="text-sm font-semibold mb-2">Unidade: {unidade}</h3>
                  <table className="w-full text-xs border">
                    <thead className="bg-muted/60">
                      <tr>
                        <th className="text-left px-2 py-1.5 border w-16">Hora</th>
                        <th className="text-left px-2 py-1.5 border">Paciente</th>
                        <th className="text-left px-2 py-1.5 border">CNS</th>
                        <th className="text-left px-2 py-1.5 border">Procedimento</th>
                        <th className="text-left px-2 py-1.5 border">Acompanhante</th>
                        <th className="text-left px-2 py-1.5 border w-20">Telefone</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lista.map((r) => (
                        <tr key={r.id}>
                          <td className="px-2 py-1.5 border font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                          <td className="px-2 py-1.5 border font-medium">{r.nome_paciente}</td>
                          <td className="px-2 py-1.5 border">{r.cns}</td>
                          <td className="px-2 py-1.5 border">{r.procedimento}</td>
                          <td className="px-2 py-1.5 border">{r.necessita_acompanhante ? (r.nome_acompanhante || "Sim") : "—"}</td>
                          <td className="px-2 py-1.5 border">{r.telefone}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          ))}

          <footer className="mt-8 pt-4 border-t text-xs text-muted-foreground flex justify-between">
            <span>Emitido em {new Date().toLocaleString("pt-BR")}</span>
            <span>Secretaria Municipal de Saúde</span>
          </footer>
        </div>
      </div>
    </>
  );
}
