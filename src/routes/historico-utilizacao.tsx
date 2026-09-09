import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/AppShell";
import { formatarDataBR } from "@/lib/exporters";
import {
  consultarHistoricoUtilizacao,
  exportarHistoricoExcel,
  exportarHistoricoPDF,
  opcoesHistorico,
  type FiltrosHistorico,
} from "@/lib/historicoUtilizacao";
import { Download, FileDown, Search } from "lucide-react";

export const Route = createFileRoute("/historico-utilizacao")({
  head: () => ({
    meta: [
      { title: "Histórico de Veículos e Motoristas — Transporte Sanitário" },
      { name: "description", content: "Consulta e exportação do histórico operacional de utilização de veículos e motoristas por período." },
      { property: "og:title", content: "Histórico de Veículos e Motoristas" },
      { property: "og:description", content: "Consulte e exporte o histórico operacional de utilização da frota por período." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HistoricoUtilizacao,
});

function primeiroDiaMes() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function HistoricoUtilizacao() {
  const [inicio, setInicio] = useState(primeiroDiaMes());
  const [fim, setFim] = useState(new Date().toISOString().slice(0, 10));
  const [veiculoId, setVeiculoId] = useState("");
  const [motoristaId, setMotoristaId] = useState("");
  const [filtros, setFiltros] = useState<FiltrosHistorico | null>(null);

  const { data: opcoes } = useQuery({ queryKey: ["historico-opcoes"], queryFn: opcoesHistorico });

  const { data: linhas = [], isFetching } = useQuery({
    queryKey: ["historico-utilizacao", filtros],
    queryFn: () => consultarHistoricoUtilizacao(filtros!),
    enabled: !!filtros,
  });

  const rotulos = useMemo(() => ({
    veiculo: filtros?.veiculoId
      ? opcoes?.veiculos.find((v) => v.id === filtros.veiculoId)?.nome ?? null
      : null,
    motorista: filtros?.motoristaId
      ? opcoes?.motoristas.find((m) => m.id === filtros.motoristaId)?.nome ?? null
      : null,
  }), [filtros, opcoes]);

  const consultar = () =>
    setFiltros({ inicio, fim, veiculoId: veiculoId || null, motoristaId: motoristaId || null });

  return (
    <>
      <PageHeader
        title="Histórico de Veículos e Motoristas"
        description="Consulte a utilização operacional da frota por período e exporte em Excel ou PDF."
      />

      <div className="p-6 space-y-6">
        <div className="rounded-xl border bg-card p-4 flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-muted-foreground flex flex-col gap-1">
            Data inicial
            <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)}
              className="h-10 rounded-lg border bg-background px-3 text-sm text-foreground" />
          </label>
          <label className="text-xs font-medium text-muted-foreground flex flex-col gap-1">
            Data final
            <input type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)}
              className="h-10 rounded-lg border bg-background px-3 text-sm text-foreground" />
          </label>
          <label className="text-xs font-medium text-muted-foreground flex flex-col gap-1">
            Veículo
            <select value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}
              className="h-10 rounded-lg border bg-background px-3 text-sm text-foreground min-w-48">
              <option value="">Todos</option>
              {opcoes?.veiculos.map((v) => (
                <option key={v.id} value={v.id}>{v.nome} · {v.placa}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-muted-foreground flex flex-col gap-1">
            Motorista
            <select value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}
              className="h-10 rounded-lg border bg-background px-3 text-sm text-foreground min-w-48">
              <option value="">Todos</option>
              {opcoes?.motoristas.map((m) => (
                <option key={m.id} value={m.id}>{m.nome}</option>
              ))}
            </select>
          </label>

          <button onClick={consultar}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
            <Search className="h-4 w-4" /> Consultar
          </button>
          <button
            onClick={() => filtros && exportarHistoricoExcel(linhas, filtros)}
            disabled={!filtros || linhas.length === 0}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
            <Download className="h-4 w-4" /> Exportar Excel
          </button>
          <button
            onClick={() => filtros && exportarHistoricoPDF(linhas, filtros, rotulos)}
            disabled={!filtros || linhas.length === 0}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted disabled:opacity-50">
            <FileDown className="h-4 w-4" /> Exportar PDF
          </button>
        </div>

        <div className="rounded-xl border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-2">Data</th>
                <th className="text-left px-3 py-2">Horário</th>
                <th className="text-left px-3 py-2">Local / Destino</th>
                <th className="text-left px-3 py-2">Veículo</th>
                <th className="text-left px-3 py-2">Motorista</th>
                <th className="text-left px-3 py-2">Origem</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="px-3 py-2 tabular-nums">{formatarDataBR(l.data)}</td>
                  <td className="px-3 py-2 font-mono">{l.horario || "—"}</td>
                  <td className="px-3 py-2">{l.local}</td>
                  <td className="px-3 py-2">{l.veiculo}</td>
                  <td className="px-3 py-2">{l.motorista}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{l.origem}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtros && <p className="p-6 text-center text-sm text-muted-foreground">Escolha o período e clique em Consultar.</p>}
          {filtros && isFetching && <p className="p-6 text-center text-sm text-muted-foreground">Consultando…</p>}
          {filtros && !isFetching && linhas.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma utilização encontrada no período.</p>
          )}
        </div>
      </div>
    </>
  );
}
