import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X, FileDown, Download, Eye } from "lucide-react";
import { listarAgendamentos } from "@/lib/agendamentos";
import { listarVeiculos } from "@/lib/veiculos";
import { agruparViagens } from "@/lib/viagens";
import { formatarDataBR } from "@/lib/exporters";
import {
  montarRelatorioDaMesa,
  gerarRelatorioDaMesaPDF,
  gerarRelatorioDaMesaExcel,
} from "@/lib/relatorioDiarioViagens";

type Props = {
  dataInicial: string;
  onClose: () => void;
};

/** Relatório gerencial: uma linha por viagem do dia. Somente leitura. */
export function RelatorioDiarioViagensDialog({ dataInicial, onClose }: Props) {
  const [data, setData] = useState(dataInicial);
  const [visualizar, setVisualizar] = useState(true);

  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: viagens = [] } = useQuery({
    queryKey: ["viagens-agrupadas", data, rows, veiculos],
    queryFn: () => agruparViagens(rows.filter((r) => r.data_viagem === data), veiculos),
    enabled: rows.length > 0 && veiculos.length > 0,
  });

  const rel = montarRelatorioDaMesa(data, viagens);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-auto">
      <div className="bg-card rounded-xl border shadow-lg w-full max-w-6xl my-6">
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <div>
            <h2 className="font-semibold">Relatório da Mesa</h2>
            <p className="text-xs text-muted-foreground">Relação de pacientes por motorista e veículo para registro dos atendentes.</p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted" aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="h-9 px-3 border rounded text-sm"
            aria-label="Data do relatório"
          />
          <button
            onClick={() => setVisualizar((v) => !v)}
            className="inline-flex items-center gap-2 h-9 px-3 rounded border text-sm font-semibold hover:bg-muted"
          >
            <Eye className="h-4 w-4" /> {visualizar ? "Ocultar" : "Visualizar"}
          </button>
          <button
            onClick={() => gerarRelatorioDiarioPDF(rel)}
            className="inline-flex items-center gap-2 h-9 px-3 rounded border text-sm font-semibold hover:bg-muted"
          >
            <FileDown className="h-4 w-4" /> Baixar PDF
          </button>
          <button
            onClick={() => gerarRelatorioDiarioExcel(rel)}
            className="inline-flex items-center gap-2 h-9 px-3 rounded bg-success text-success-foreground text-sm font-semibold hover:opacity-90"
          >
            <Download className="h-4 w-4" /> Baixar Excel
          </button>
        </div>

        {visualizar && (
          <div className="p-5 space-y-5 text-sm">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              Data: <strong className="text-foreground">{formatarDataBR(data)}</strong>
            </p>

            {rel.grupos.length === 0 && (
              <p className="rounded-lg border p-6 text-center text-muted-foreground">
                Nenhum paciente associado a viagens nesta data.
              </p>
            )}

            {rel.grupos.map((grupo) => (
              <section key={grupo.id} className="overflow-hidden rounded-lg border">
                <div className="grid gap-1 border-b bg-muted/30 px-3 py-2 text-xs sm:grid-cols-3">
                  <p><strong>Motorista:</strong> {grupo.motorista}</p>
                  <p><strong>Veículo:</strong> {grupo.veiculo}</p>
                  <p><strong>Placa:</strong> {grupo.placa}</p>
                  <p><strong>Destino:</strong> {grupo.destino}</p>
                </div>
                <div className="overflow-auto">
                  <table className="w-full min-w-[720px] text-xs">
                    <thead className="bg-muted/60">
                      <tr>
                        {["Paciente", "Horário de saída", "Local de embarque", "Registro do atendente"].map((h) => (
                          <th key={h} className="whitespace-nowrap border-b px-2 py-2 text-left font-semibold">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {grupo.pacientes.map((paciente) => (
                        <tr key={paciente.id} className="border-b last:border-0">
                          <td className="px-2 py-2 font-medium">{paciente.paciente}</td>
                          <td className="px-2 py-2 font-mono">{paciente.horarioSaida}</td>
                          <td className="px-2 py-2">{paciente.localEmbarque}</td>
                          <td className="h-9 px-2 py-2" aria-label="Espaço para registro do atendente"></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
