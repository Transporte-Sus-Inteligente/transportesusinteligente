import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X, FileDown, Download, Eye } from "lucide-react";
import { listarAgendamentos } from "@/lib/agendamentos";
import { listarVeiculos } from "@/lib/veiculos";
import { listarUtilizacoesExtras } from "@/lib/utilizacoesExtras";
import { agruparViagens } from "@/lib/viagens";
import { formatarDataBR } from "@/lib/exporters";
import {
  montarRelatorioDiario,
  gerarRelatorioDiarioPDF,
  gerarRelatorioDiarioExcel,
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
  const { data: extras = [] } = useQuery({
    queryKey: ["utilizacoes-extras", data],
    queryFn: () => listarUtilizacoesExtras({ data, incluirCanceladas: true }),
  });
  const { data: viagens = [] } = useQuery({
    queryKey: ["viagens-agrupadas", data, rows, veiculos],
    queryFn: () => agruparViagens(rows.filter((r) => r.data_viagem === data), veiculos),
    enabled: rows.length > 0 && veiculos.length > 0,
  });

  const rel = montarRelatorioDiario(data, viagens, extras, veiculos);
  const r = rel.resumo;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-auto">
      <div className="bg-card rounded-xl border shadow-lg w-full max-w-6xl my-6">
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <div>
            <h2 className="font-semibold">Relatório Diário de Viagens</h2>
            <p className="text-xs text-muted-foreground">Visão gerencial de todas as viagens e utilizações da frota do dia.</p>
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
          <div className="p-5 space-y-6 text-sm">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              Data: <strong className="text-foreground">{formatarDataBR(data)}</strong>
            </p>

            <div className="overflow-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/60">
                  <tr>
                    {["Nº", "Saída", "Retorno", "Veículo", "Placa", "Motorista", "Destino", "Unidades", "Pac.", "Pass.", "Situação", "Observação"].map((h) => (
                      <th key={h} className="text-left px-2 py-1.5 border-b font-semibold whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rel.linhas.length === 0 && (
                    <tr><td colSpan={12} className="px-2 py-6 text-center text-muted-foreground">Nenhuma viagem programada nesta data.</td></tr>
                  )}
                  {rel.linhas.map((l) => (
                    <tr key={l.numero} className="border-b last:border-0">
                      <td className="px-2 py-1.5 font-mono">{l.numero}</td>
                      <td className="px-2 py-1.5 font-mono">{l.saida}</td>
                      <td className="px-2 py-1.5 font-mono">{l.retorno}</td>
                      <td className="px-2 py-1.5">{l.veiculo}</td>
                      <td className="px-2 py-1.5 font-mono">{l.placa}</td>
                      <td className="px-2 py-1.5 font-medium">{l.motorista}</td>
                      <td className="px-2 py-1.5">{l.destino}</td>
                      <td className="px-2 py-1.5">{l.unidades}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{l.pacientes}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{l.passageiros}</td>
                      <td className="px-2 py-1.5">{l.situacao}</td>
                      <td className="px-2 py-1.5 text-muted-foreground">{l.observacao}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {rel.extras.length > 0 && (
              <div>
                <h3 className="font-semibold text-sm mb-2">Outras utilizações da frota</h3>
                <div className="overflow-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/60">
                      <tr>
                        {["Saída", "Retorno", "Veículo", "Motorista", "Finalidade", "Destino", "Situação"].map((h) => (
                          <th key={h} className="text-left px-2 py-1.5 border-b font-semibold whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rel.extras.map((e, i) => (
                        <tr key={`${e.veiculo}-${e.saida}-${i}`} className="border-b last:border-0">
                          <td className="px-2 py-1.5 font-mono">{e.saida}</td>
                          <td className="px-2 py-1.5 font-mono">{e.retorno}</td>
                          <td className="px-2 py-1.5">{e.veiculo}</td>
                          <td className="px-2 py-1.5">{e.motorista}</td>
                          <td className="px-2 py-1.5">{e.finalidade}</td>
                          <td className="px-2 py-1.5">{e.destino}</td>
                          <td className="px-2 py-1.5">{e.situacao}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div>
              <h3 className="font-semibold text-sm mb-2">Resumo do dia</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                {[
                  ["Total de viagens", r.totalViagens],
                  ["Veículos utilizados", r.veiculosUtilizados],
                  ["Pacientes", r.totalPacientes],
                  ["Passageiros", r.totalPassageiros],
                  ["Motorista nominal", r.viagensMotoristaNominal],
                  ["Plantão", r.viagensPlantao],
                  ["Motorista externo", r.viagensMotoristaExterno],
                  ["Utilizações extras", r.utilizacoesExtras],
                  ["Total de utilizações da frota", r.totalUtilizacoesFrota],
                ].map(([label, valor]) => (
                  <div key={String(label)} className="rounded border p-2">
                    <div className="text-muted-foreground">{label}</div>
                    <div className="font-bold text-base">{valor}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
