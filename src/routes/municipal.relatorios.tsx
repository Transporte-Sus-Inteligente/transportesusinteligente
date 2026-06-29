import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, FileDown, Printer } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { DateRangeFilter, formatRangeBR } from "@/components/DateRangeFilter";
import { listarAgendamentosPorTipo, getAcompanhantes, STATUS_LIST } from "@/lib/agendamentos";
import {
  TIPOS_ATENDIMENTO_MUNICIPAL,
  TIPO_ATENDIMENTO_MUNICIPAL_LABEL,
  isTipoAtendimentoMunicipal,
} from "@/lib/transporte-municipal";
import {
  exportarExcelMunicipal,
  gerarPDFMunicipal,
  type FiltrosMunicipais,
} from "@/lib/relatoriosMunicipais";

export const Route = createFileRoute("/municipal/relatorios")({
  head: () => ({
    meta: [
      { title: "Relatórios Municipais — Barra do Piraí" },
      { name: "description", content: "Relatórios do transporte municipal interno de Barra do Piraí." },
    ],
  }),
  component: MunicipalRelatorios,
});

function MunicipalRelatorios() {
  const hoje = new Date().toISOString().slice(0, 10);
  const [inicio, setInicio] = useState(hoje);
  const [fim, setFim] = useState(hoje);
  const [tipo, setTipo] = useState("");
  const [status, setStatus] = useState("");
  const [unidade, setUnidade] = useState("");
  const [bairro, setBairro] = useState("");
  const [veiculo, setVeiculo] = useState("");
  const [motorista, setMotorista] = useState("");
  const [paciente, setPaciente] = useState("");
  const [cpf, setCpf] = useState("");
  const [agrup, setAgrup] = useState<
    "data" | "tipo" | "unidade" | "bairro" | "veiculo" | "motorista" | "paciente" | "status"
  >("data");

  const { data: rows = [] } = useQuery({
    queryKey: ["agendamentos", "municipal"],
    queryFn: () => listarAgendamentosPorTipo("municipal"),
  });

  const filtrados = useMemo(() => {
    const u = (s: string) => s.trim().toLowerCase();
    return rows.filter((r) => {
      if (r.data_viagem < inicio || r.data_viagem > fim) return false;
      if (tipo && r.tipo_atendimento_municipal !== tipo) return false;
      if (status && r.status !== status) return false;
      if (unidade && !u(r.unidade_destino ?? "").includes(u(unidade))) return false;
      if (bairro && !u(r.bairro ?? "").includes(u(bairro))) return false;
      if (veiculo && !u(`${r.veiculo ?? ""} ${r.veiculo_placa ?? ""}`).includes(u(veiculo))) return false;
      if (motorista && !u(r.motorista_nome ?? "").includes(u(motorista))) return false;
      if (paciente && !u(r.nome_paciente).includes(u(paciente))) return false;
      if (cpf && !(r.cpf ?? "").replace(/\D/g, "").includes(cpf.replace(/\D/g, ""))) return false;
      return true;
    });
  }, [rows, inicio, fim, tipo, status, unidade, bairro, veiculo, motorista, paciente, cpf]);

  // KPIs
  const kpis = useMemo(() => {
    const porTipo: Record<string, number> = {};
    for (const t of TIPOS_ATENDIMENTO_MUNICIPAL) porTipo[t] = 0;
    let confirmados = 0, faltas = 0, cancelados = 0, semContato = 0, aguardando = 0, comAcomp = 0;
    for (const r of filtrados) {
      if (isTipoAtendimentoMunicipal(r.tipo_atendimento_municipal)) porTipo[r.tipo_atendimento_municipal]++;
      if (r.status === "Confirmado") confirmados++;
      if (r.status === "Faltou") faltas++;
      if (r.status === "Cancelado") cancelados++;
      if (r.status === "Sem contato") semContato++;
      if (!r.veiculo_id) aguardando++;
      if (getAcompanhantes(r).length > 0) comAcomp++;
    }
    return { total: filtrados.length, porTipo, confirmados, faltas, cancelados, semContato, aguardando, comAcomp };
  }, [filtrados]);

  // Agrupamento
  const grupos = useMemo(() => {
    const m = new Map<string, typeof filtrados>();
    for (const r of filtrados) {
      let k = "—";
      switch (agrup) {
        case "data": k = r.data_viagem; break;
        case "tipo": k = isTipoAtendimentoMunicipal(r.tipo_atendimento_municipal)
          ? TIPO_ATENDIMENTO_MUNICIPAL_LABEL[r.tipo_atendimento_municipal] : "—"; break;
        case "unidade": k = r.unidade_destino ?? "—"; break;
        case "bairro": k = r.bairro ?? "—"; break;
        case "veiculo": k = [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Sem veículo"; break;
        case "motorista": k = r.motorista_nome ?? "Sem motorista"; break;
        case "paciente": k = r.nome_paciente; break;
        case "status": k = r.status; break;
      }
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtrados, agrup]);

  const filtrosObj: FiltrosMunicipais = {
    inicio, fim,
    tipo: tipo ? (TIPO_ATENDIMENTO_MUNICIPAL_LABEL[tipo as never] ?? tipo) : undefined,
    status: status || undefined,
    unidade: unidade || undefined,
    bairro: bairro || undefined,
    veiculo: veiculo || undefined,
    motorista: motorista || undefined,
    paciente: paciente || undefined,
    cpf: cpf || undefined,
  };

  return (
    <>
      <PageHeader
        title="Relatórios Municipais"
        description={`Período: ${formatRangeBR(inicio, fim)} · ${filtrados.length} atendimento(s)`}
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => exportarExcelMunicipal(filtrados)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90">
              <Download className="h-4 w-4" /> Excel
            </button>
            <button onClick={() => gerarPDFMunicipal(filtrados, filtrosObj)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <FileDown className="h-4 w-4" /> PDF
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <Printer className="h-4 w-4" /> Imprimir
            </button>
          </div>
        }
      />

      <div className="p-8 space-y-6">
        {/* Filtros */}
        <div className="rounded-xl border bg-card p-4 space-y-3 no-print">
          <DateRangeFilter inicio={inicio} fim={fim} onChange={(i, f) => { setInicio(i); setFim(f); }} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="h-9 px-2 border rounded text-sm">
              <option value="">Todos os tipos</option>
              {TIPOS_ATENDIMENTO_MUNICIPAL.map((t) => (
                <option key={t} value={t}>{TIPO_ATENDIMENTO_MUNICIPAL_LABEL[t]}</option>
              ))}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 px-2 border rounded text-sm">
              <option value="">Todos os status</option>
              {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input placeholder="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="Bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="Veículo/Placa" value={veiculo} onChange={(e) => setVeiculo(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="Motorista" value={motorista} onChange={(e) => setMotorista(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="Paciente" value={paciente} onChange={(e) => setPaciente(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="CPF" value={cpf} onChange={(e) => setCpf(e.target.value)} className="h-9 px-2 border rounded text-sm" />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <label className="text-muted-foreground">Agrupar por:</label>
            <select value={agrup} onChange={(e) => setAgrup(e.target.value as never)} className="h-9 px-2 border rounded text-sm">
              <option value="data">Data</option>
              <option value="tipo">Tipo de atendimento</option>
              <option value="unidade">Unidade</option>
              <option value="bairro">Bairro</option>
              <option value="veiculo">Veículo</option>
              <option value="motorista">Motorista</option>
              <option value="paciente">Paciente</option>
              <option value="status">Status</option>
            </select>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
          <Kpi label="Total" value={kpis.total} />
          {TIPOS_ATENDIMENTO_MUNICIPAL.map((t) => (
            <Kpi key={t} label={TIPO_ATENDIMENTO_MUNICIPAL_LABEL[t]} value={kpis.porTipo[t]} />
          ))}
          <Kpi label="Confirmados" value={kpis.confirmados} tone="success" />
          <Kpi label="Faltas" value={kpis.faltas} tone="warning" />
          <Kpi label="Cancelados" value={kpis.cancelados} tone="destructive" />
          <Kpi label="Sem contato" value={kpis.semContato} />
          <Kpi label="Aguardando logística" value={kpis.aguardando} />
          <Kpi label="Com acompanhante" value={kpis.comAcomp} />
        </div>

        {/* Tabela agrupada */}
        <div className="rounded-xl border bg-card overflow-hidden print-area">
          {filtrados.length === 0 ? (
            <p className="text-center text-muted-foreground py-12 text-sm">
              Nenhum atendimento municipal nos filtros selecionados.
            </p>
          ) : (
            grupos.map(([grupo, lista]) => (
              <div key={grupo} className="border-b last:border-0">
                <div className="px-4 py-2 bg-muted/40 text-sm font-semibold flex items-center justify-between">
                  <span>{grupo}</span>
                  <span className="text-xs font-mono text-muted-foreground">{lista.length}</span>
                </div>
                <table className="w-full text-xs">
                  <thead className="bg-muted/20">
                    <tr>
                      <th className="text-left px-3 py-1.5 border-b">Data</th>
                      <th className="text-left px-3 py-1.5 border-b">Hora</th>
                      <th className="text-left px-3 py-1.5 border-b">Paciente</th>
                      <th className="text-left px-3 py-1.5 border-b">CPF</th>
                      <th className="text-left px-3 py-1.5 border-b">Tipo</th>
                      <th className="text-left px-3 py-1.5 border-b">Unidade</th>
                      <th className="text-left px-3 py-1.5 border-b">Bairro</th>
                      <th className="text-left px-3 py-1.5 border-b">Veículo</th>
                      <th className="text-left px-3 py-1.5 border-b">Motorista</th>
                      <th className="text-left px-3 py-1.5 border-b">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((r) => (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className="px-3 py-1.5">{r.data_viagem.split("-").reverse().join("/")}</td>
                        <td className="px-3 py-1.5 font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                        <td className="px-3 py-1.5 font-medium">{r.nome_paciente}</td>
                        <td className="px-3 py-1.5">{r.cpf}</td>
                        <td className="px-3 py-1.5">{isTipoAtendimentoMunicipal(r.tipo_atendimento_municipal) ? TIPO_ATENDIMENTO_MUNICIPAL_LABEL[r.tipo_atendimento_municipal] : "—"}</td>
                        <td className="px-3 py-1.5">{r.unidade_destino}</td>
                        <td className="px-3 py-1.5">{r.bairro ?? "—"}</td>
                        <td className="px-3 py-1.5">{[r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="px-3 py-1.5">{r.motorista_nome ?? "—"}</td>
                        <td className="px-3 py-1.5">{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "success" | "warning" | "destructive" }) {
  const color =
    tone === "success" ? "text-success" :
    tone === "warning" ? "text-warning" :
    tone === "destructive" ? "text-destructive" : "text-foreground";
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-xl font-bold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}
